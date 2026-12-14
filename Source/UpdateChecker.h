#pragma once

#include <juce_core/juce_core.h>
#include <juce_events/juce_events.h>

namespace unitylink
{
/** Revisa en segundo plano, sin bloquear la interfaz, si hay una version mas
    nueva de UnityLink publicada en GitHub Releases, comparando con
    UNITYLINK_VERSION. No descarga ni instala nada por su cuenta (un plugin
    cargado dentro de un DAW no puede reemplazarse a si mismo con seguridad):
    solo avisa, con un link de descarga directo, para que el usuario decida
    cuando actualizar. Si el repositorio de GitHub es privado, o no hay
    conexion, la revision simplemente no encuentra nada que avisar -- nunca
    bloquea ni rompe el plugin. */
class UpdateChecker final : private juce::Thread
{
public:
    UpdateChecker() : juce::Thread ("UnityLink-UpdateCheck") {}
    ~UpdateChecker() override { stopThread (4000); }

    using Callback = std::function<void (juce::String newVersion, juce::String downloadUrl)>;

    /** Lanza la revision en un hilo aparte; `cb` se llama en el hilo de
        mensajes (seguro para tocar la interfaz) solo si hay una version mas
        nueva disponible. */
    void checkAsync (Callback cb)
    {
        callback = std::move (cb);
        startThread (juce::Thread::Priority::low);
    }

private:
    /* Solo avisa de versiones NUEVAS DEL PLUGIN. El repositorio publica en
       los mismos releases tanto el plugin como UnityLink Studio, y a veces un
       release sale sin los instaladores del plugin (p.ej. solo Studio). Por
       eso no se usa "releases/latest": se recorren los releases publicados y
       se toma el mas nuevo que trae el instalador del plugin para ESTE
       sistema, y el link apunta a ese archivo exacto (nunca a Studio). */
    void run() override
    {
       #if JUCE_WINDOWS
        const juce::String assetName ("UnityLink-Windows-Setup.exe");
       #elif JUCE_MAC
        const juce::String assetName ("UnityLink-macOS-Installer.pkg");
       #else
        const juce::String assetName ("UnityLink-Linux-VST3.zip");
       #endif

        juce::URL url ("https://api.github.com/repos/nachopeace77/UnityLink/releases?per_page=30");
        const auto opts = juce::URL::InputStreamOptions (juce::URL::ParameterHandling::inAddress)
                               .withConnectionTimeoutMs (6000)
                               .withExtraHeaders ("User-Agent: UnityLink-Plugin\r\nAccept: application/vnd.github+json");

        auto stream = url.createInputStream (opts);
        if (stream == nullptr || threadShouldExit())
            return;

        const auto body = stream->readEntireStreamAsString();
        if (threadShouldExit())
            return;

        const auto parsed = juce::JSON::parse (body);
        const auto* releases = parsed.getArray();
        if (releases == nullptr)
            return;

        juce::String bestVersion, bestUrl;
        for (const auto& rel : *releases)
        {
            if ((bool) rel.getProperty ("draft", false) || (bool) rel.getProperty ("prerelease", false))
                continue;

            auto tag = rel.getProperty ("tag_name", juce::var()).toString();
            if (tag.startsWithChar ('v')) tag = tag.substring (1);
            if (tag.isEmpty() || (bestVersion.isNotEmpty() && ! isNewer (tag, bestVersion)))
                continue;

            if (const auto* assets = rel.getProperty ("assets", juce::var()).getArray())
                for (const auto& a : *assets)
                    if (a.getProperty ("name", juce::var()).toString() == assetName)
                    {
                        bestVersion = tag;
                        bestUrl = a.getProperty ("browser_download_url", juce::var()).toString();
                        break;
                    }
        }

        if (bestVersion.isEmpty() || bestUrl.isEmpty())
            return;

        if (! isNewer (bestVersion, juce::String (UNITYLINK_VERSION)))
            return;

        if (callback != nullptr && ! threadShouldExit())
        {
            auto cb = callback;
            const auto remote = bestVersion, downloadUrl = bestUrl;
            juce::MessageManager::callAsync ([cb, remote, downloadUrl]
            {
                cb (remote, downloadUrl);
            });
        }
    }

    // Compara versiones "1.2.0" estilo semver (sin sufijos de pre-release).
    static bool isNewer (const juce::String& remote, const juce::String& current)
    {
        const auto pr = juce::StringArray::fromTokens (remote, ".", {});
        const auto pc = juce::StringArray::fromTokens (current, ".", {});
        const int n = juce::jmax (pr.size(), pc.size());
        for (int i = 0; i < n; ++i)
        {
            const int a = i < pr.size() ? pr[i].getIntValue() : 0;
            const int b = i < pc.size() ? pc[i].getIntValue() : 0;
            if (a != b)
                return a > b;
        }
        return false;
    }

    Callback callback;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (UpdateChecker)
};
} // namespace unitylink
