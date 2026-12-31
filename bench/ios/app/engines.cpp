// All engines in one app, chosen by engine=tinyasr|kirinki|crispasr|sherpa or the name of a Core ML
// one, which are Swift (../coreml).
#include "../../android/runner/runner.h"

std::unique_ptr<Engine> load_tinyasr(const Args& args, int threads);
std::unique_ptr<Engine> load_kirinki(const Args& args, int threads);
std::unique_ptr<Engine> load_crispasr(const Args& args, int threads);
std::unique_ptr<Engine> load_sherpa(const Args& args, int threads);

extern "C" {
char* coreml_load(const char* engine, const char* folder, const char* profile);
char* coreml_transcribe(const char* language, const float* samples, long count, char** error);
}

namespace {

std::string take(char* text) {
    std::string copy = text;
    free(text);
    return copy;
}

struct CoreMl : Engine {
    explicit CoreMl(const Args& args) {
        if (char* error = coreml_load(need(args, "engine").c_str(), need(args, "dir").c_str(), get(args, "profile", "app").c_str())) {
            throw std::runtime_error(take(error));
        }
    }
    std::string transcribe(const std::vector<float>& samples, const std::string& language) override {
        char* error = nullptr;
        char* text = coreml_transcribe(language.c_str(), samples.data(), static_cast<long>(samples.size()), &error);
        if (!text) throw std::runtime_error(take(error));
        return take(text);
    }
};

}  // namespace

std::unique_ptr<Engine> load_engine(const Args& args, int threads) {
    const std::string engine = need(args, "engine");
    if (engine == "tinyasr") return load_tinyasr(args, threads);
    if (engine == "kirinki") return load_kirinki(args, threads);
    if (engine == "crispasr") return load_crispasr(args, threads);
    if (engine == "sherpa") return load_sherpa(args, threads);
    return std::make_unique<CoreMl>(args);
}
