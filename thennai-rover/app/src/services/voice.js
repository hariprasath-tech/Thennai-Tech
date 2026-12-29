// npm install ws node-record-lpcm16 speaker   (recording needs SoX: brew install sox)
import { randomUUID } from "node:crypto";
import record from "node-record-lpcm16";
import Speaker from "speaker";
import WebSocket from "ws";

const URL = "wss://api.meta.ai/v1/voice/realtime";
const RATE = 24000;

const HANDSHAKE = {
    "model": "muse-realtime-voice-1.0",
    "authorization": {
        "access_token": process.env.MODEL_API_KEY
    },
    "session": {
        "instructions": "You are a friendly assistant. Keep answers short.",
        "audio": {
            "input": {
                "format": {
                    "type": "audio/pcm",
                    "rate": 24000
                },
                "turn_detection": {
                    "create_response": true,
                    "vad_settings": {
                        "type": "native_vad",
                        "endpointing_delay_ms": 600
                    }
                }
            },
            "output": {
                "format": {
                    "type": "audio/pcm",
                    "rate": 24000
                },
                "voice": "jade"
            }
        }
    }
};

const clientEvent = (type, fields = {}) =>
    JSON.stringify({ event_id: `evt_${randomUUID()}`, type, message: { type, ...fields } });

const newSpeaker = () => new Speaker({ channels: 1, bitDepth: 16, sampleRate: RATE });

const ws = new WebSocket(URL);
let speaker = newSpeaker();
let interrupted = false;

ws.on("open", () => ws.send(JSON.stringify(HANDSHAKE)));

ws.on("message", (raw) => {
    const event = JSON.parse(raw.toString());
    const message = event.message ?? {};
    switch (message.type ?? event.type) {
        case "session.created": {
            console.log("Connected. Start talking, and press Ctrl+C to stop.");
            record
                .record({ sampleRate: RATE, channels: 1, audioType: "raw" })
                .stream()
                .on("data", (pcm) => ws.send(clientEvent("input_audio_buffer.append", { audio: pcm.toString("base64") })));
            break;
        }
        case "response.created":
            interrupted = false;
            break;
        case "response.output_audio.delta":
            if (!interrupted) speaker.write(Buffer.from(message.delta, "base64"));
            break;
        case "input_audio_buffer.speech_started":
            // The user started talking: stop the current reply and drop the rest of its audio.
            interrupted = true;
            speaker.destroy();
            speaker = newSpeaker();
            break;
        case "conversation.item.input_audio_transcription.completed":
            console.log(`You: ${message.transcript}`);
            break;
        case "response.output_audio_transcript.done":
            console.log(`Model: ${message.transcript}`);
            break;
        case "error":
            console.error(`Error: ${message.error?.message}`);
            break;
    }
});

ws.on("close", (code, reason) => {
    console.log(`Session closed: ${code} ${reason}`);
    process.exit(0);
});
