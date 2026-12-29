# Phone runners, one executable per engine (build.sh). The engines come from their own releases:
# Kirinki and sherpa-onnx are fetched here, CrispASR and TinyASR are passed in when available.
cmake_minimum_required(VERSION 3.22)
project(android_speed LANGUAGES C CXX)
include(FetchContent)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_BUILD_RPATH "$ORIGIN")

set(CRISPASR_LIB "" CACHE FILEPATH "libcrispasr_cohere*.so for the phone, optional")
set(TINYASR_LIB "" CACHE FILEPATH "libtinyasr_c.a for the phone, optional")

FetchContent_Declare(kirinki
    GIT_REPOSITORY https://github.com/Feanor-Labs/kirinki.git
    GIT_TAG ce75215bc6523349849b7a239e8759f66dda9e6b
    SOURCE_SUBDIR cpp)
FetchContent_Declare(sherpa
    URL https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.13.8/sherpa-onnx-v1.13.8-android.tar.bz2
    URL_HASH SHA256=2ff63469a71cb6009aa2e3ed5f4a670f8abdcbe4bb9ffd23776afc792a6b4f44)
FetchContent_Declare(sherpa_header
    URL https://raw.githubusercontent.com/k2-fsa/sherpa-onnx/v1.13.8/sherpa-onnx/c-api/c-api.h
    DOWNLOAD_NO_EXTRACT ON)
FetchContent_MakeAvailable(kirinki sherpa sherpa_header)

# add_runner(<engine>): runner/main.cpp with runner/<engine>.cpp as the executable run-<engine>.
function(add_runner engine)
    add_executable(run-${engine} runner/main.cpp runner/${engine}.cpp)
    target_compile_options(run-${engine} PRIVATE -O2 -Wall -Wextra)
endfunction()

add_runner(kirinki)
target_link_libraries(run-kirinki PRIVATE kirinki)

add_runner(sherpa)
set(SHERPA_LIBS ${sherpa_SOURCE_DIR}/arm64-v8a)
target_include_directories(run-sherpa PRIVATE ${sherpa_header_SOURCE_DIR})
target_link_libraries(run-sherpa PRIVATE ${SHERPA_LIBS}/libsherpa-onnx-c-api.so ${SHERPA_LIBS}/libonnxruntime.so)
file(COPY ${SHERPA_LIBS}/libsherpa-onnx-c-api.so ${SHERPA_LIBS}/libonnxruntime.so DESTINATION ${CMAKE_BINARY_DIR})

if(CRISPASR_LIB)
    # The header of the release the library is built from.
    FetchContent_Declare(crispasr_header
        URL https://raw.githubusercontent.com/CrispStrobe/CrispASR/v0.8.57/src/cohere_v2.h
        DOWNLOAD_NO_EXTRACT ON)
    FetchContent_MakeAvailable(crispasr_header)
    add_runner(crispasr)
    target_include_directories(run-crispasr PRIVATE ${crispasr_header_SOURCE_DIR})
    target_link_libraries(run-crispasr PRIVATE ${CRISPASR_LIB})
    file(COPY ${CRISPASR_LIB} DESTINATION ${CMAKE_BINARY_DIR})
endif()

if(TINYASR_LIB)
    add_runner(tinyasr)
    target_link_libraries(run-tinyasr PRIVATE ${TINYASR_LIB} log)
endif()
