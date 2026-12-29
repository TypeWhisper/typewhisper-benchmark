//! C functions around TinyASR's full-context pass, for the phone runner (../runner/tinyasr.cpp).

use std::ffi::{CStr, CString, c_char};

use tinyasr::{DEFAULT_BEAM, Models, Transcription};

unsafe fn text<'a>(pointer: *const c_char) -> &'a str {
    unsafe { CStr::from_ptr(pointer) }.to_str().unwrap_or_default()
}

/// Loads a language pack; null when it cannot be read.
///
/// # Safety
/// `pack` and `vad` are NUL-terminated paths.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tinyasr_load(pack: *const c_char, vad: *const c_char, threads: usize) -> *mut Models {
    match unsafe { Models::load_file(text(pack), text(vad)) } {
        Ok(mut models) => {
            models.set_threads(threads);
            Box::into_raw(Box::new(models))
        }
        Err(_) => std::ptr::null_mut(),
    }
}

/// # Safety
/// `models` comes from `tinyasr_load` and is not used afterwards.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tinyasr_free(models: *mut Models) {
    drop(unsafe { Box::from_raw(models) });
}

/// Transcribes 16 kHz mono samples; null when the pack does not know the language.
///
/// # Safety
/// `models` comes from `tinyasr_load`, `language` is NUL-terminated and `samples` holds `count` values.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tinyasr_transcribe(
    models: *const Models,
    language: *const c_char,
    samples: *const f32,
    count: usize,
) -> *mut c_char {
    let models = unsafe { &*models };
    // The pointer of an empty C++ vector can be null, which from_raw_parts does not allow.
    let samples = if count == 0 { &[] } else { unsafe { std::slice::from_raw_parts(samples, count) } };
    let Ok(mut pass) = Transcription::new(models, unsafe { text(language) }, DEFAULT_BEAM) else {
        return std::ptr::null_mut();
    };
    pass.push(samples);
    pass.finish();
    let mut out = String::new();
    for word in pass.flatten() {
        if !out.is_empty() && !word.join {
            out.push(' ');
        }
        out.push_str(&word.text);
    }
    CString::new(out).map_or(std::ptr::null_mut(), CString::into_raw)
}

/// # Safety
/// `text` comes from `tinyasr_transcribe` and is not used afterwards.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tinyasr_free_text(text: *mut c_char) {
    drop(unsafe { CString::from_raw(text) });
}
