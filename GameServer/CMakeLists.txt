cmake_minimum_required(VERSION 3.20)
project(GameServer CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

include(FetchContent)

FetchContent_Declare(
        json
        GIT_REPOSITORY https://github.com/nlohmann/json.git
        GIT_TAG v3.11.3
)
FetchContent_MakeAvailable(json)

FetchContent_Declare(
        crow
        GIT_REPOSITORY https://github.com/CrowCpp/Crow.git
        GIT_TAG v1.2.0
)
set(CROW_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(CROW_BUILD_TESTS OFF CACHE BOOL "" FORCE)
FetchContent_MakeAvailable(crow)

FetchContent_Declare(
        googletest
        GIT_REPOSITORY https://github.com/google/googletest.git
        GIT_TAG v1.15.2
)
set(gtest_force_shared_crt ON CACHE BOOL "" FORCE)
FetchContent_MakeAvailable(googletest)

FetchContent_Declare(
        googlebenchmark
        GIT_REPOSITORY https://github.com/google/benchmark.git
        GIT_TAG v1.9.0
)
set(BENCHMARK_ENABLE_TESTING OFF CACHE BOOL "" FORCE)
set(BENCHMARK_ENABLE_GTEST_TESTS OFF CACHE BOOL "" FORCE)
FetchContent_MakeAvailable(googlebenchmark)

find_package(Threads REQUIRED)

file(GLOB_RECURSE CORE_SOURCES CONFIGURE_DEPENDS "src/*.cpp")
list(REMOVE_ITEM CORE_SOURCES "${CMAKE_CURRENT_SOURCE_DIR}/src/main.cpp")

add_library(GameServerCore STATIC ${CORE_SOURCES})
target_include_directories(GameServerCore PUBLIC "include")

if (MSVC)
    target_compile_options(GameServerCore PUBLIC /utf-8)
endif ()

target_link_libraries(GameServerCore PUBLIC
        Crow::Crow
        nlohmann_json::nlohmann_json
        Threads::Threads
)

if (WIN32)
    target_link_libraries(GameServerCore PUBLIC ws2_32 wsock32)
endif ()

add_executable(${PROJECT_NAME} "src/main.cpp")
target_link_libraries(${PROJECT_NAME} PRIVATE GameServerCore)


enable_testing()
include(GoogleTest)

add_executable(unit_tests
        "tests/unit/test_player.cpp"
        "tests/unit/test_guessing.cpp"
)
target_link_libraries(unit_tests PRIVATE
        GameServerCore
        GTest::gtest_main
        GTest::gmock
)
gtest_discover_tests(unit_tests PROPERTIES LABELS "unit")

add_executable(integration_tests
        "tests/integration/test_room_flow.cpp"
)
target_link_libraries(integration_tests PRIVATE
        GameServerCore
        GTest::gtest_main
        GTest::gmock
)
gtest_discover_tests(integration_tests PROPERTIES LABELS "integration")

add_executable(perf_benchmarks
        "tests/performance/bench_game.cpp"
)
target_link_libraries(perf_benchmarks PRIVATE
        GameServerCore
        benchmark::benchmark_main
)