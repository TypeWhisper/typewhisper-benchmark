// sherpa-onnx models with the settings of TypeWhisper for Android (greedy search, CPU provider).
// Arguments: type=transducer|whisper|canary|sensevoice|moonshine|nemotron, dir=<model folder>, and
// optionally encoder=, decoder=, joiner= and tokens= for other file names in it.
//
// Recordings over 28 s are cut for Whisper, which takes 30 s at most; TypeWhisper looks for the
// quietest spot in the last 4 s before the limit, and so does this. Nemotron streams 50 ms at a
// time as fast as it takes them, with TypeWhisper's 0.5 s of silence before and 1.5 s after.
#include "runner.h"

#include <c-api.h>

#include <algorithm>

namespace {

constexpr int RATE = 16000;

std::string trimmed(const std::string& text) {
    const auto first = text.find_first_not_of(" \t\n");
    return first == std::string::npos ? "" : text.substr(first, text.find_last_not_of(" \t\n") - first + 1);
}

struct Files {
    std::string encoder, decoder, joiner, tokens;
    Files(const Args& args) {
        const std::string dir = need(args, "dir") + "/";
        encoder = dir + get(args, "encoder", "encoder.int8.onnx");
        decoder = dir + get(args, "decoder", "decoder.int8.onnx");
        joiner = dir + get(args, "joiner", "joiner.int8.onnx");
        tokens = dir + get(args, "tokens", "tokens.txt");
    }
};

struct Offline : Engine {
    std::string type, language;
    Files files;
    SherpaOnnxOfflineRecognizerConfig config{};
    const SherpaOnnxOfflineRecognizer* recognizer = nullptr;

    Offline(const Args& args, int threads) : type(need(args, "type")), files(args) {
        config.feat_config = {RATE, 80};
        config.decoding_method = "greedy_search";
        auto& model = config.model_config;
        model.tokens = files.tokens.c_str();
        model.num_threads = threads;
        model.provider = "cpu";
        if (type == "transducer") {
            model.transducer = {files.encoder.c_str(), files.decoder.c_str(), files.joiner.c_str()};
            model.model_type = "nemo_transducer";
        } else if (type == "whisper") {
            model.whisper.encoder = files.encoder.c_str();
            model.whisper.decoder = files.decoder.c_str();
            model.whisper.task = "transcribe";
            model.whisper.tail_paddings = -1;
            model.model_type = "whisper";
        } else if (type == "canary") {
            model.canary.encoder = files.encoder.c_str();
            model.canary.decoder = files.decoder.c_str();
            model.canary.use_pnc = 1;
        } else if (type == "sensevoice") {
            model.sense_voice.model = files.encoder.c_str();
            model.sense_voice.use_itn = 1;
        } else if (type == "moonshine") {
            model.moonshine.encoder = files.encoder.c_str();
            model.moonshine.merged_decoder = files.decoder.c_str();
        } else {
            throw std::runtime_error("unknown type " + type);
        }
        use_language("en");
        recognizer = SherpaOnnxCreateOfflineRecognizer(&config);
        if (!recognizer) throw std::runtime_error("sherpa-onnx could not load the model");
    }
    ~Offline() override { SherpaOnnxDestroyOfflineRecognizer(recognizer); }

    void use_language(const std::string& code) {
        language = code;
        auto& model = config.model_config;
        const std::string& hint = language == "auto" && type != "sensevoice" ? empty : language;
        if (type == "whisper") model.whisper.language = hint.c_str();
        if (type == "sensevoice") model.sense_voice.language = hint.c_str();
        if (type == "canary") model.canary.src_lang = model.canary.tgt_lang = hint.c_str();
    }

    std::string piece(const float* samples, size_t count) {
        const SherpaOnnxOfflineStream* stream = SherpaOnnxCreateOfflineStream(recognizer);
        SherpaOnnxAcceptWaveformOffline(stream, RATE, samples, static_cast<int32_t>(count));
        SherpaOnnxDecodeOfflineStream(recognizer, stream);
        const SherpaOnnxOfflineRecognizerResult* result = SherpaOnnxGetOfflineStreamResult(stream);
        std::string text = result && result->text ? result->text : "";
        SherpaOnnxDestroyOfflineRecognizerResult(result);
        SherpaOnnxDestroyOfflineStream(stream);
        return trimmed(text);
    }

    std::string transcribe(const std::vector<float>& samples, const std::string& code) override {
        const bool takes_language = type == "whisper" || type == "canary" || type == "sensevoice";
        if (takes_language && code != language) {
            use_language(code);
            SherpaOnnxOfflineRecognizerSetConfig(recognizer, &config);
        }
        if (type != "whisper") return piece(samples.data(), samples.size());
        std::string text;
        for (size_t from = 0; from < samples.size();) {
            const size_t to = whisper_cut(samples, from);
            const std::string part = piece(&samples[from], to - from);
            if (!part.empty()) text += (text.empty() ? "" : " ") + part;
            from = to;
        }
        return text;
    }

    static size_t whisper_cut(const std::vector<float>& samples, size_t from) {
        const size_t limit = 28 * RATE, window = RATE / 10;
        if (samples.size() - from <= limit) return samples.size();
        size_t cut = from + limit;
        double quietest = 1e30;
        for (size_t at = from + limit - 4 * RATE; at + window <= from + limit; at += window) {
            double energy = 0;
            for (size_t i = at; i < at + window; i++) energy += samples[i] * samples[i];
            if (energy < quietest) {
                quietest = energy;
                cut = at + window / 2;
            }
        }
        return cut;
    }

    const std::string empty;
};

struct Nemotron : Engine {
    const SherpaOnnxOnlineRecognizer* recognizer;

    Nemotron(const Args& args, int threads) {
        const Files files(args);
        SherpaOnnxOnlineRecognizerConfig config{};
        config.feat_config = {RATE, 80};
        config.decoding_method = "greedy_search";
        auto& model = config.model_config;
        model.transducer = {files.encoder.c_str(), files.decoder.c_str(), files.joiner.c_str()};
        model.tokens = files.tokens.c_str();
        model.num_threads = threads;
        model.provider = "cpu";
        model.model_type = "nemo_transducer";
        recognizer = SherpaOnnxCreateOnlineRecognizer(&config);
        if (!recognizer) throw std::runtime_error("sherpa-onnx could not load the model");
    }
    ~Nemotron() override { SherpaOnnxDestroyOnlineRecognizer(recognizer); }

    std::string transcribe(const std::vector<float>& samples, const std::string& language) override {
        const SherpaOnnxOnlineStream* stream = SherpaOnnxCreateOnlineStream(recognizer);
        SherpaOnnxOnlineStreamSetOption(stream, "language", language.c_str());
        auto feed = [&](const float* audio, size_t count) {
            SherpaOnnxOnlineStreamAcceptWaveform(stream, RATE, audio, static_cast<int32_t>(count));
            decode(stream);
        };
        const std::vector<float> silence(RATE * 3 / 2, 0.0f);
        feed(silence.data(), RATE / 2);
        const size_t chunk = RATE / 20;
        for (size_t at = 0; at < samples.size(); at += chunk) feed(&samples[at], std::min(chunk, samples.size() - at));
        feed(silence.data(), silence.size());
        SherpaOnnxOnlineStreamInputFinished(stream);
        decode(stream);
        const SherpaOnnxOnlineRecognizerResult* result = SherpaOnnxGetOnlineStreamResult(recognizer, stream);
        std::string text = result && result->text ? result->text : "";
        SherpaOnnxDestroyOnlineRecognizerResult(result);
        SherpaOnnxDestroyOnlineStream(stream);
        return trimmed(text);
    }

    void decode(const SherpaOnnxOnlineStream* stream) {
        while (SherpaOnnxIsOnlineStreamReady(recognizer, stream)) SherpaOnnxDecodeOnlineStream(recognizer, stream);
    }
};

}  // namespace

std::unique_ptr<Engine> load_engine(const Args& args, int threads) {
    if (need(args, "type") == "nemotron") return std::make_unique<Nemotron>(args, threads);
    return std::make_unique<Offline>(args, threads);
}
