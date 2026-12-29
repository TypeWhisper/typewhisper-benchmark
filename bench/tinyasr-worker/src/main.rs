//! Reads one JSON request per line on stdin and answers with one JSON line on stdout.
//!
//! Requests: `{"id", "load": ["fr-de", ...]}` loads language packs,
//! `{"id", "pack", "lang", "mode": "file" | "live", "file"}` transcribes a 16 kHz mono 16-bit WAV.
//! Arguments: the folder with the unpacked models, and the number of threads.
//!
//! `durationMs` covers the recognition call only, without reading the audio file or loading a pack.

use std::cell::Cell;
use std::collections::HashMap;
use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::time::Instant;

use serde_json::{Value, json};
use tinyasr::{DEFAULT_BEAM, Event, Models, Options, SAMPLE_RATE, Session, Transcription, Word};

/// Audio handed to a live session at a time (100 ms).
const LIVE_CHUNK: usize = SAMPLE_RATE as usize / 10;

struct Packs {
    dir: PathBuf,
    threads: usize,
    loaded: HashMap<String, Models>,
}

impl Packs {
    fn get(&mut self, pack: &str) -> Result<&Models, String> {
        if !self.loaded.contains_key(pack) {
            let asr = self.dir.join(format!("{pack}.tzf"));
            let mut models =
                Models::load_file(&asr, self.dir.join("silero_vad.onnx")).map_err(|e| format!("{}: {e}", asr.display()))?;
            models.set_threads(self.threads);
            self.loaded.insert(pack.to_string(), models);
        }
        Ok(&self.loaded[pack])
    }
}

/// The samples of a 16 kHz mono 16-bit PCM WAV, scaled to [-1, 1].
fn read_wav(path: &Path) -> Result<Vec<f32>, String> {
    let bytes = std::fs::read(path).map_err(|e| format!("{}: {e}", path.display()))?;
    if bytes.len() < 12 || &bytes[..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        return Err("not a WAV file".into());
    }
    let u16_at = |i: usize| u16::from_le_bytes([bytes[i], bytes[i + 1]]);
    let u32_at = |i: usize| u32::from_le_bytes([bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]]);
    let mut at = 12;
    let mut supported = false;
    while at + 8 <= bytes.len() {
        let size = u32_at(at + 4) as usize;
        let body = at + 8;
        let end = body.saturating_add(size).min(bytes.len());
        match &bytes[at..at + 4] {
            b"fmt " if end - body >= 16 => {
                let (channels, rate, bits) = (u16_at(body + 2), u32_at(body + 4), u16_at(body + 14));
                if (channels, rate, bits) != (1, SAMPLE_RATE, 16) {
                    return Err(format!("expected 16 kHz mono 16-bit audio, got {rate} Hz, {channels} channel(s), {bits} bit"));
                }
                supported = true;
            }
            b"data" if supported => {
                return Ok(bytes[body..end]
                    .chunks_exact(2)
                    .map(|s| i16::from_le_bytes([s[0], s[1]]) as f32 / 32768.0)
                    .collect());
            }
            _ => {}
        }
        at = end + size % 2;
    }
    Err("WAV file without PCM data".into())
}

fn append(text: &mut String, words: &[Word]) {
    for word in words {
        if !text.is_empty() && !word.join {
            text.push(' ');
        }
        text.push_str(&word.text);
    }
}

/// The full-context pass over a finished recording.
fn transcribe_file(models: &Models, lang: &str, pcm: &[f32]) -> Result<String, String> {
    let mut pass = Transcription::new(models, lang, DEFAULT_BEAM)?;
    pass.push(pcm);
    pass.finish();
    let mut text = String::new();
    for words in pass {
        append(&mut text, &words);
    }
    Ok(text)
}

/// A live session fed as fast as it takes the audio. Its clock shows the time of the audio, as if every
/// chunk was handled at once, so the result does not depend on how busy the machine is.
fn transcribe_live(models: &Models, lang: &str, pcm: &[f32]) -> Result<String, String> {
    let now = Rc::new(Cell::new(0.0f64));
    let clock = Rc::clone(&now);
    let options = Options { clock: Some(Box::new(move || clock.get())), ..Options::default() };
    let mut session = Session::new(models, lang, options)?;
    let mut text = String::new();
    let mut take = |events: Vec<Event>| {
        for event in events {
            if let Event::Commit(words) = event {
                append(&mut text, &words);
            }
        }
    };
    for chunk in pcm.chunks(LIVE_CHUNK) {
        now.set(now.get() + chunk.len() as f64 / SAMPLE_RATE as f64);
        take(session.push(chunk));
    }
    take(session.finish());
    Ok(text)
}

fn handle(packs: &mut Packs, request: &Value) -> Result<Value, String> {
    if let Some(load) = request["load"].as_array() {
        for pack in load {
            packs.get(pack.as_str().ok_or("load: expected pack names")?)?;
        }
        return Ok(json!({}));
    }
    let field = |name: &str| request[name].as_str().ok_or(format!("missing \"{name}\""));
    let (lang, mode) = (field("lang")?, field("mode")?);
    let pcm = read_wav(Path::new(field("file")?))?;
    let models = packs.get(field("pack")?)?;
    let start = Instant::now();
    let text = match mode {
        "file" => transcribe_file(models, lang, &pcm)?,
        "live" => transcribe_live(models, lang, &pcm)?,
        other => return Err(format!("unknown mode \"{other}\"")),
    };
    Ok(json!({ "text": text, "durationMs": start.elapsed().as_secs_f64() * 1000.0 }))
}

fn main() {
    let mut args = std::env::args().skip(1);
    let (Some(dir), Some(Ok(threads))) = (args.next(), args.next().map(|n| n.parse())) else {
        eprintln!("usage: tinyasr-worker <models folder> <threads>");
        std::process::exit(2);
    };
    let mut packs = Packs { dir: dir.into(), threads, loaded: HashMap::new() };
    let mut out = std::io::stdout();
    let mut answer = |line: Value| {
        // The benchmark is gone when stdout is closed.
        if writeln!(out, "{line}").and_then(|()| out.flush()).is_err() {
            std::process::exit(0);
        }
    };
    answer(json!({ "ready": true }));
    for line in std::io::stdin().lock().lines() {
        let Ok(line) = line else { break };
        let request: Value = match serde_json::from_str(&line) {
            Ok(request) => request,
            Err(_) => continue,
        };
        let mut response = handle(&mut packs, &request).unwrap_or_else(|error| json!({ "error": error }));
        response["id"] = request["id"].clone();
        answer(response);
    }
}
