// TinyASR's full-context pass through the C functions of ../tinyasr-c. Arguments: dir=<folder with
// the unpacked language packs and silero_vad.onnx>, pack=<language pack>.
#include "runner.h"

extern "C" {
void* tinyasr_load(const char* pack, const char* vad, size_t threads);
void tinyasr_free(void* models);
char* tinyasr_transcribe(const void* models, const char* language, const float* samples, size_t count);
void tinyasr_free_text(char* text);
}

namespace {

struct TinyAsr : Engine {
    void* models;

    TinyAsr(const Args& args, int threads) {
        const std::string dir = need(args, "dir") + "/";
        models = tinyasr_load((dir + need(args, "pack") + ".tzf").c_str(), (dir + "silero_vad.onnx").c_str(), static_cast<size_t>(threads));
        if (!models) throw std::runtime_error("TinyASR could not load the language pack");
    }
    ~TinyAsr() override { tinyasr_free(models); }

    std::string transcribe(const std::vector<float>& samples, const std::string& language) override {
        char* text = tinyasr_transcribe(models, language.c_str(), samples.data(), samples.size());
        if (!text) throw std::runtime_error("TinyASR could not transcribe");
        std::string copy = text;
        tinyasr_free_text(text);
        return copy;
    }
};

}  // namespace

std::unique_ptr<Engine> load_engine(const Args& args, int threads) { return std::make_unique<TinyAsr>(args, threads); }
