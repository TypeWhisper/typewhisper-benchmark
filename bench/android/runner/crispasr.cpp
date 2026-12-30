// Cohere Transcribe 2 in CrispASR's cohere_v2 backend, set up like TypeWhisper for Android: greedy,
// clean mode, word timestamps. Argument: model=<.gguf>.
#include "runner.h"

#include <cohere_v2.h>

namespace {

struct Cohere : Engine {
    cohere_v2_context* context;

    Cohere(const Args& args, int threads) {
        cohere_v2_context_params params = cohere_v2_context_default_params();
        params.n_threads = threads;
        params.verbosity = 0;
        params.use_gpu = get(args, "gpu") == "1";
        params.beam_size = 1;
        params.word_timestamps = true;
        params.timestamp_mode = COHERE_V2_TIMESTAMPS_BOUNDARY;
        context = cohere_v2_init_from_file(need(args, "model").c_str(), params);
        if (!context) throw std::runtime_error("CrispASR could not load the model");
    }
    ~Cohere() override { cohere_v2_free(context); }

    std::string transcribe(const std::vector<float>& samples, const std::string& language) override {
        cohere_v2_result* result = cohere_v2_transcribe_ex(context, samples.data(), static_cast<int>(samples.size()), language.c_str(), "clean");
        if (!result) throw std::runtime_error("CrispASR could not transcribe");
        std::string text = result->text ? result->text : "";
        cohere_v2_result_free(result);
        return text;
    }
};

}  // namespace

std::unique_ptr<Engine> load_engine(const Args& args, int threads) { return std::make_unique<Cohere>(args, threads); }
