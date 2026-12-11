#pragma once

#include <juce_core/juce_core.h>
#include <atomic>

// Idioma de la interfaz (inglés / español). Lo elige el usuario en AJUSTES;
// en "Auto" se usa el idioma del sistema operativo.
namespace unitylink
{
enum class Lang { Es = 0, En = 1 };

inline std::atomic<int>& languageStore() { static std::atomic<int> l { -1 }; return l; }

inline Lang systemLanguage()
{
    return juce::SystemStats::getUserLanguage().startsWithIgnoreCase ("es")
        || juce::SystemStats::getDisplayLanguage().startsWithIgnoreCase ("es") ? Lang::Es : Lang::En;
}

inline Lang language()
{
    const int l = languageStore().load();
    return l < 0 ? systemLanguage() : (Lang) l;
}

/** pref: "auto", "es" o "en" */
inline void setLanguagePreference (const juce::String& pref)
{
    languageStore().store (pref == "es" ? 0 : pref == "en" ? 1 : -1);
}

/** Texto en el idioma actual. Ambos argumentos en UTF-8. */
inline juce::String T (const char* es, const char* en)
{
    return juce::String::fromUTF8 (language() == Lang::En ? en : es);
}
} // namespace unitylink
