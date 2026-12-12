#pragma once

#include <cstdint>

// Protocolo binario UnityLink v1 (little-endian), un paquete por mensaje WebSocket.
//
//  0  'U'            1  'L'            2  versión (1)     3  códec (Codec)
//  4  canales        5  flags (bit0 = DAW reproduciendo)  6-7  muestras por canal
//  8-11  sample rate              12-15  posición del DAW en ms (int32, -1 = desconocida)
//  16-19 número de secuencia      20...  payload (Opus o PCM entrelazado)
//
// Agrupado (v1.2): 'U' 'M' cantidad 0, y luego por cada paquete: largo u16 + paquete 'UL' completo.
// El plugin envía 4 paquetes de 10 ms por mensaje (40 ms).
namespace unitylink
{
enum class Codec : uint8_t
{
    Opus  = 1,
    Pcm16 = 2,
    Pcm24 = 3
};

constexpr int kHeaderSize = 20;

struct PacketHeader
{
    Codec codec = Codec::Opus;
    uint8_t channels = 2;
    bool playing = false;
    uint16_t frameSamples = 0;
    uint32_t sampleRate = 48000;
    int32_t positionMs = -1;
    uint32_t seq = 0;

    static void put16 (uint8_t* p, uint32_t v) noexcept { p[0] = (uint8_t) v; p[1] = (uint8_t) (v >> 8); }
    static void put32 (uint8_t* p, uint32_t v) noexcept { for (int i = 0; i < 4; ++i) p[i] = (uint8_t) (v >> (8 * i)); }

    void write (uint8_t* p) const noexcept
    {
        p[0] = 'U';
        p[1] = 'L';
        p[2] = 1;
        p[3] = (uint8_t) codec;
        p[4] = channels;
        p[5] = playing ? 1 : 0;
        put16 (p + 6, frameSamples);
        put32 (p + 8, sampleRate);
        put32 (p + 12, (uint32_t) positionMs);
        put32 (p + 16, seq);
    }
};
} // namespace unitylink
