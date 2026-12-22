import asyncio, base64, json, sys
import edge_tts

async def main():
    text, voice, rate = sys.argv[1], sys.argv[2], sys.argv[3]
    com = edge_tts.Communicate(text, voice, rate=rate, boundary="WordBoundary")
    audio = bytearray(); words = []; wt = []; wd = []
    async for ch in com.stream():
        if ch["type"] == "audio":
            audio += ch["data"]
        elif ch["type"] == "WordBoundary":
            words.append(ch["text"]); wt.append(ch["offset"] / 10000); wd.append(ch["duration"] / 10000)  # 100ns -> ms
    print(json.dumps({"audio": base64.b64encode(bytes(audio)).decode(), "words": words, "wtimes": wt, "wdurations": wd}))
asyncio.run(main())
