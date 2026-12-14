cmake_minimum_required(VERSION 3.22)

set(CMAKE_OSX_DEPLOYMENT_TARGET "10.15" CACHE STRING "Minimum macOS version")
if(NOT CMAKE_OSX_ARCHITECTURES AND APPLE)
    set(CMAKE_OSX_ARCHITECTURES "arm64;x86_64" CACHE STRING "Universal binary")
endif()

# Version del plugin: la pone CI desde el tag del release (variable de entorno
# UNITYLINK_VERSION, p.ej. "1.1.14"), asi el plugin sabe que version es de
# verdad y el aviso "Version X disponible" desaparece al actualizar.
set(UL_VERSION "1.1.0")
if(DEFINED ENV{UNITYLINK_VERSION} AND "$ENV{UNITYLINK_VERSION}" MATCHES "^[0-9]+\\.[0-9]+\\.[0-9]+$")
    set(UL_VERSION "$ENV{UNITYLINK_VERSION}")
endif()

project(UnityLink VERSION ${UL_VERSION} LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

include(FetchContent)

set(UNITYLINK_FORMATS "VST3;AU;Standalone" CACHE STRING "Formatos del plugin")
set(UNITYLINK_AAX_SDK "" CACHE PATH "Ruta al AAX SDK de Avid (opcional, para Pro Tools)")
set(UNITYLINK_LOCAL_FONTS "" CACHE PATH "Carpeta local con las fuentes Barlow (opcional)")
option(UNITYLINK_BUILD_TESTS "Compilar el test de streaming por consola" OFF)

# ---------------------------------------------------------------- JUCE
FetchContent_Declare(JUCE
    GIT_REPOSITORY https://github.com/juce-framework/JUCE.git
    GIT_TAG        8.0.4
    GIT_SHALLOW    ON)
FetchContent_MakeAvailable(JUCE)

# ---------------------------------------------------------------- Opus
set(OPUS_BUILD_PROGRAMS OFF CACHE BOOL "" FORCE)
set(OPUS_BUILD_TESTING OFF CACHE BOOL "" FORCE)
set(OPUS_BUILD_SHARED_LIBRARY OFF CACHE BOOL "" FORCE)
set(OPUS_INSTALL_PKG_CONFIG_MODULE OFF CACHE BOOL "" FORCE)
set(OPUS_INSTALL_CMAKE_CONFIG_MODULE OFF CACHE BOOL "" FORCE)
if(APPLE)
    # Binario universal: evita intrínsecos x86 en el slice arm64
    set(OPUS_DISABLE_INTRINSICS ON CACHE BOOL "" FORCE)
endif()
FetchContent_Declare(opus
    GIT_REPOSITORY https://github.com/xiph/opus.git
    GIT_TAG        v1.5.2
    GIT_SHALLOW    ON)
FetchContent_MakeAvailable(opus)

# ---------------------------------------------------------------- QR
FetchContent_Declare(qrcodegen
    GIT_REPOSITORY https://github.com/nayuki/QR-Code-generator.git
    GIT_TAG        v1.8.0
    GIT_SHALLOW    ON)
FetchContent_MakeAvailable(qrcodegen)
add_library(ul_qrcodegen STATIC ${qrcodegen_SOURCE_DIR}/cpp/qrcodegen.cpp)
target_include_directories(ul_qrcodegen PUBLIC ${qrcodegen_SOURCE_DIR}/cpp)

# ---------------------------------------------------------------- Fuentes (Barlow, OFL)
# Cada fuente vive en su propia carpeta dentro de google/fonts
# (ofl/<familia>/Archivo.ttf).
set(UL_FONT_DIR "${CMAKE_BINARY_DIR}/fonts")
set(UL_FONT_FILES "")
foreach(f Barlow-Light Barlow-Medium Barlow-SemiBold)
    string(REGEX REPLACE "-.*" "" ulFam "${f}")
    string(TOLOWER "${ulFam}" ulFamLower)
    set(dst "${UL_FONT_DIR}/${f}.ttf")
    if(NOT EXISTS "${dst}" AND UNITYLINK_LOCAL_FONTS AND EXISTS "${UNITYLINK_LOCAL_FONTS}/${f}.ttf")
        file(COPY "${UNITYLINK_LOCAL_FONTS}/${f}.ttf" DESTINATION "${UL_FONT_DIR}")
    endif()
    if(NOT EXISTS "${dst}")
        file(DOWNLOAD "https://raw.githubusercontent.com/google/fonts/main/ofl/${ulFamLower}/${f}.ttf" "${dst}" STATUS st)
        list(GET st 0 code)
        if(NOT code EQUAL 0)
            file(REMOVE "${dst}")
        endif()
    endif()
    if(EXISTS "${dst}")
        list(APPEND UL_FONT_FILES "${dst}")
    endif()
endforeach()
list(LENGTH UL_FONT_FILES UL_FONT_COUNT)

# ---------------------------------------------------------------- Plugin
set(UL_FORMATS ${UNITYLINK_FORMATS})
if(UNITYLINK_AAX_SDK)
    juce_set_aax_sdk_path(${UNITYLINK_AAX_SDK})
    list(APPEND UL_FORMATS AAX)
endif()

juce_add_plugin(UnityLink
    COMPANY_NAME                "Peace Audio Labs"
    COMPANY_WEBSITE             "https://www.peaceaudiolabs.com"
    COMPANY_COPYRIGHT           "Peace Audio Labs. Designed by Nacho Peace"
    BUNDLE_ID                   com.peaceaudiolabs.unitylink
    PLUGIN_MANUFACTURER_CODE    Peac
    PLUGIN_CODE                 Ulnk
    PRODUCT_NAME                "UnityLink"
    DESCRIPTION                 "Real-time remote listening"
    FORMATS                     ${UL_FORMATS}
    IS_SYNTH                    FALSE
    NEEDS_MIDI_INPUT            FALSE
    NEEDS_MIDI_OUTPUT           FALSE
    IS_MIDI_EFFECT              FALSE
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    MICROPHONE_PERMISSION_ENABLED TRUE
    MICROPHONE_PERMISSION_TEXT  "UnityLink streams its audio input to your clients. / UnityLink transmite el audio de entrada a tus clientes."
    VST3_CATEGORIES             Fx Tools
    AU_MAIN_TYPE                kAudioUnitType_Effect
    AAX_CATEGORY                AAX_ePlugInCategory_None
    COPY_PLUGIN_AFTER_BUILD     FALSE)

set(UL_CORE_SOURCES
    Source/StreamEngine.cpp
    Source/WebSocketClient.cpp
    Source/WebSocketWin.cpp)
if(APPLE)
    list(APPEND UL_CORE_SOURCES Source/WebSocketMac.mm)
    set_source_files_properties(Source/WebSocketMac.mm PROPERTIES COMPILE_OPTIONS "-fno-objc-arc")
endif()

target_sources(UnityLink PRIVATE
    ${UL_CORE_SOURCES}
    Source/PluginProcessor.cpp
    Source/PluginEditor.cpp)

target_compile_definitions(UnityLink PUBLIC
    JUCE_WEB_BROWSER=0
    JUCE_USE_CURL=0
    JUCE_VST3_CAN_REPLACE_VST2=0
    JUCE_DISPLAY_SPLASH_SCREEN=0
    UNITYLINK_VERSION="${PROJECT_VERSION}")

if(UL_FONT_COUNT EQUAL 3)
    juce_add_binary_data(UnityLinkData SOURCES ${UL_FONT_FILES})
    target_link_libraries(UnityLink PRIVATE UnityLinkData)
    target_compile_definitions(UnityLink PUBLIC UNITYLINK_HAS_FONTS=1)
    message(STATUS "UnityLink: fuentes Barlow embebidas")
else()
    target_compile_definitions(UnityLink PUBLIC UNITYLINK_HAS_FONTS=0)
    message(WARNING "UnityLink: no se encontraron todas las fuentes (Barlow), se usará la fuente del sistema")
endif()

if(MSVC)
    target_compile_options(UnityLink PRIVATE /utf-8)
endif()

set(UNITYLINK_EXTRA_DEFS "" CACHE STRING "Definiciones extra (solo para builds de prueba)")
if(UNITYLINK_EXTRA_DEFS)
    target_compile_definitions(UnityLink PUBLIC ${UNITYLINK_EXTRA_DEFS})
endif()

target_link_libraries(UnityLink
    PRIVATE
        juce::juce_audio_utils
        opus
        ul_qrcodegen
    PUBLIC
        juce::juce_recommended_config_flags
        juce::juce_recommended_lto_flags
        juce::juce_recommended_warning_flags)

if(WIN32)
    target_link_libraries(UnityLink PRIVATE winhttp)
endif()

# ---------------------------------------------------------------- Test de streaming (consola)
if(UNITYLINK_BUILD_TESTS)
    juce_add_console_app(UnityLinkStreamTest PRODUCT_NAME "UnityLinkStreamTest")
    target_sources(UnityLinkStreamTest PRIVATE tests/StreamTest.cpp ${UL_CORE_SOURCES})
    target_include_directories(UnityLinkStreamTest PRIVATE Source)
    target_compile_definitions(UnityLinkStreamTest PRIVATE JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 UNITYLINK_VERSION="${PROJECT_VERSION}")
    if(MSVC)
        target_compile_options(UnityLinkStreamTest PRIVATE /utf-8)
    endif()
    target_link_libraries(UnityLinkStreamTest PRIVATE juce::juce_core juce::juce_audio_basics juce::juce_events opus)
    if(WIN32)
        target_link_libraries(UnityLinkStreamTest PRIVATE winhttp)
    endif()
endif()

# Captura de la interfaz sin DAW (solo Linux, se usa en CI)
if(UNITYLINK_BUILD_TESTS AND CMAKE_SYSTEM_NAME STREQUAL "Linux")
    juce_add_console_app(UnityLinkSnapshot PRODUCT_NAME "UnityLinkSnapshot")
    target_sources(UnityLinkSnapshot PRIVATE tests/Snapshot.cpp)
    target_include_directories(UnityLinkSnapshot PRIVATE Source $<TARGET_PROPERTY:UnityLink,INCLUDE_DIRECTORIES>)
    target_compile_definitions(UnityLinkSnapshot PRIVATE $<TARGET_PROPERTY:UnityLink,COMPILE_DEFINITIONS>)
    target_link_libraries(UnityLinkSnapshot PRIVATE UnityLink)
endif()
