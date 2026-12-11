#include "WebSocketClient.h"
#include "Lang.h"
#include <vector>

namespace unitylink
{
WebSocketClient::Endpoint WebSocketClient::parse (const juce::String& url)
{
    Endpoint e;
    auto u = url.trim();
    bool explicitScheme = true;

    if (u.startsWithIgnoreCase ("wss://") || u.startsWithIgnoreCase ("https://"))
        e.secure = true;
    else if (u.startsWithIgnoreCase ("ws://") || u.startsWithIgnoreCase ("http://"))
        e.secure = false;
    else
        explicitScheme = false;

    if (explicitScheme)
        u = u.fromFirstOccurrenceOf ("://", false, false);

    auto hostPort = u.upToFirstOccurrenceOf ("/", false, false);
    auto path = u.fromFirstOccurrenceOf ("/", true, false);

    bool explicitPort = hostPort.containsChar (':');
    e.host = explicitPort ? hostPort.upToLastOccurrenceOf (":", false, false) : hostPort;
    e.host = e.host.trim();

    if (e.host.isEmpty())
        return e;

    if (! explicitScheme)
    {
        const bool local = e.host == "localhost" || e.host.containsOnly ("0123456789.");
        const int p = explicitPort ? hostPort.fromLastOccurrenceOf (":", false, false).getIntValue() : 443;
        e.secure = ! local && p == 443;
    }

    e.port = explicitPort ? hostPort.fromLastOccurrenceOf (":", false, false).getIntValue()
                          : (e.secure ? 443 : 80);
    e.path = (path.isEmpty() || path == "/") ? juce::String ("/ws") : path;
    e.valid = e.port > 0 && e.port < 65536;
    return e;
}

//==============================================================================
namespace
{
class PlainWebSocket final : public WebSocketClient
{
public:
    ~PlainWebSocket() override { close(); }

    bool connect (const juce::String& url, juce::String& error) override
    {
        auto ep = parse (url);
        if (! ep.valid) { error = T ("URL de servidor inválida", "Invalid server URL"); return false; }

        if (ep.secure)
        {
            error = T ("wss:// no está disponible en esta plataforma. Usa ws://servidor:puerto", "wss:// is not available on this platform. Use ws://server:port");
            return false;
        }

        if (! socket.connect (ep.host, ep.port, 6000))
        {
            error = T ("No se pudo conectar a ", "Could not connect to ") + ep.host + ":" + juce::String (ep.port);
            return false;
        }

        uint8_t keyBytes[16];
        for (auto& b : keyBytes) b = (uint8_t) rng.nextInt (256);
        const auto key = juce::Base64::toBase64 (keyBytes, sizeof (keyBytes));

        juce::String req;
        req << "GET " << ep.path << " HTTP/1.1\r\n"
            << "Host: " << ep.host << ":" << ep.port << "\r\n"
            << "Upgrade: websocket\r\n"
            << "Connection: Upgrade\r\n"
            << "Sec-WebSocket-Key: " << key << "\r\n"
            << "Sec-WebSocket-Version: 13\r\n"
            << "User-Agent: UnityLink\r\n\r\n";

        if (! writeAll (req.toRawUTF8(), (int) req.getNumBytesAsUTF8()))
        {
            error = T ("No se pudo enviar el handshake", "Could not send the handshake");
            return false;
        }

        std::string response;
        while (response.size() < 8192)
        {
            if (socket.waitUntilReady (true, 6000) != 1)
            {
                error = T ("El servidor no respondió", "The server did not respond");
                return false;
            }
            char c = 0;
            if (socket.read (&c, 1, true) != 1)
            {
                error = T ("Conexión cerrada durante el handshake", "Connection closed during handshake");
                return false;
            }
            response.push_back (c);
            if (response.size() >= 4 && response.compare (response.size() - 4, 4, "\r\n\r\n") == 0)
                break;
        }

        if (response.rfind ("HTTP/1.1 101", 0) != 0)
        {
            error = T ("El servidor rechazó la conexión: ", "The server refused the connection: ")
                  + juce::String (response.substr (0, response.find ("\r\n")));
            return false;
        }

        open = true;
        return true;
    }

    bool sendText (const juce::String& text) override
    {
        return sendFrame (0x1, text.toRawUTF8(), text.getNumBytesAsUTF8());
    }

    bool sendBinary (const void* data, size_t size) override
    {
        return sendFrame (0x2, data, size);
    }

    bool poll (juce::StringArray& received, std::vector<juce::MemoryBlock>& binary) override
    {
        if (! open) return false;

        while (socket.waitUntilReady (true, 0) == 1)
        {
            uint8_t h[2];
            if (! readExact (h, 2)) return fail();

            const bool fin = (h[0] & 0x80) != 0;
            const int opcode = h[0] & 0x0f;
            const bool masked = (h[1] & 0x80) != 0;
            uint64_t len = h[1] & 0x7f;

            if (len == 126)
            {
                uint8_t b[2];
                if (! readExact (b, 2)) return fail();
                len = ((uint64_t) b[0] << 8) | b[1];
            }
            else if (len == 127)
            {
                uint8_t b[8];
                if (! readExact (b, 8)) return fail();
                len = 0;
                for (int i = 0; i < 8; ++i) len = (len << 8) | b[i];
            }

            if (len > (16u << 20)) return fail();

            uint8_t mask[4] = {};
            if (masked && ! readExact (mask, 4)) return fail();

            std::vector<char> payload ((size_t) len);
            if (len > 0 && ! readExact (payload.data(), (int) len)) return fail();
            if (masked)
                for (size_t i = 0; i < payload.size(); ++i) payload[i] ^= (char) mask[i & 3];

            switch (opcode)
            {
                case 0x0: // continuación
                    fragment.insert (fragment.end(), payload.begin(), payload.end());
                    if (fin)
                    {
                        if (fragmentIsText) received.add (juce::String::fromUTF8 (fragment.data(), (int) fragment.size()));
                        else                binary.emplace_back (fragment.data(), fragment.size());
                        fragment.clear();
                    }
                    break;
                case 0x1:
                    if (fin) received.add (juce::String::fromUTF8 (payload.data(), (int) payload.size()));
                    else { fragment = payload; fragmentIsText = true; }
                    break;
                case 0x2:
                    if (fin) binary.emplace_back (payload.data(), payload.size());
                    else { fragment = payload; fragmentIsText = false; }
                    break;
                case 0x8:
                    sendFrame (0x8, nullptr, 0);
                    return fail();
                case 0x9:
                    sendFrame (0xA, payload.data(), payload.size());
                    break;
                default:
                    break;
            }
        }

        return open && socket.isConnected();
    }

    void close() override
    {
        if (open)
        {
            const uint8_t code[2] = { 0x03, 0xe8 }; // 1000
            sendFrame (0x8, code, 2);
        }
        open = false;
        socket.close();
    }

private:
    bool fail() { open = false; socket.close(); return false; }

    bool writeAll (const void* data, int size)
    {
        auto* p = static_cast<const char*> (data);
        while (size > 0)
        {
            const int w = socket.write (p, size);
            if (w <= 0) return false;
            p += w;
            size -= w;
        }
        return true;
    }

    bool readExact (void* data, int size)
    {
        auto* p = static_cast<char*> (data);
        while (size > 0)
        {
            const int r = socket.read (p, size, true);
            if (r <= 0) return false;
            p += r;
            size -= r;
        }
        return true;
    }

    bool sendFrame (uint8_t opcode, const void* data, size_t len)
    {
        if (! open && opcode != 0x8) return false;

        frame.clear();
        frame.reserve (len + 14);
        frame.push_back ((uint8_t) (0x80 | opcode));

        if (len < 126)
            frame.push_back ((uint8_t) (0x80 | len));
        else if (len < 65536)
        {
            frame.push_back (0x80 | 126);
            frame.push_back ((uint8_t) (len >> 8));
            frame.push_back ((uint8_t) len);
        }
        else
        {
            frame.push_back (0x80 | 127);
            for (int i = 7; i >= 0; --i) frame.push_back ((uint8_t) ((uint64_t) len >> (8 * i)));
        }

        uint8_t mask[4];
        for (auto& m : mask) m = (uint8_t) rng.nextInt (256);
        frame.insert (frame.end(), mask, mask + 4);

        auto* src = static_cast<const uint8_t*> (data);
        for (size_t i = 0; i < len; ++i) frame.push_back (src[i] ^ mask[i & 3]);

        if (! writeAll (frame.data(), (int) frame.size()))
            return fail();
        return true;
    }

    juce::StreamingSocket socket;
    juce::Random rng;
    std::vector<uint8_t> frame;
    std::vector<char> fragment;
    bool fragmentIsText = false;
    bool open = false;
};
} // namespace

#if ! defined (_WIN32) && ! defined (__APPLE__)
std::unique_ptr<WebSocketClient> createNativeWebSocket() { return nullptr; }
#endif

std::unique_ptr<WebSocketClient> WebSocketClient::create (const juce::String& url)
{
    const auto ep = parse (url);
    if (! ep.valid) return nullptr;

    if (ep.secure)
        if (auto native = createNativeWebSocket())
            return native;

    return std::make_unique<PlainWebSocket>();
}

} // namespace unitylink
