/* Web Worker: demuxes local MP4 with mp4box 0.5.2 and decodes frames via WebCodecs.
 * Supports adaptive resolution, JPEG quality, frame stepping, and backpressure
 * so mobile phones stay smooth and within low memory budgets.
 */
/* eslint-disable no-undef */
importScripts('/assets/vendor/mp4box.all.min.js');

const FPS = 25;

self.onmessage = async ({ data }) => {
  const clipUrl = data?.url;
  const OUT_W = data?.outW || 810;
  const OUT_H = data?.outH || 1080;
  const QUALITY = data?.quality ?? 0.88;
  const STEP = Math.max(1, data?.step || 1);

  try {
    if (typeof VideoDecoder === 'undefined' || typeof OffscreenCanvas === 'undefined') {
      throw new Error('WebCodecs unavailable in this browser.');
    }

    const res = await fetch(clipUrl);
    if (!res.ok) throw new Error(`Clip fetch failed: ${res.status}`);
    const arrayBuffer = await res.arrayBuffer();
    arrayBuffer.fileStart = 0;

    const mp4boxfile = MP4Box.createFile();
    const samples = [];
    let videoTrack = null;

    await new Promise((resolve, reject) => {
      mp4boxfile.onError = err => reject(new Error(String(err)));
      mp4boxfile.onReady = info => {
        videoTrack = info.videoTracks[0];
        if (!videoTrack) return reject(new Error('No video track found.'));
        mp4boxfile.setExtractionOptions(videoTrack.id, null, { nbSamples: 100000 });
        mp4boxfile.start();
      };
      mp4boxfile.onSamples = (_id, _user, chunk) => {
        for (const s of chunk) samples.push(s);
      };
      mp4boxfile.appendBuffer(arrayBuffer);
      mp4boxfile.flush();
      setTimeout(() => (videoTrack && samples.length ? resolve() : reject(new Error('MP4 demux produced no samples.'))), 0);
    });

    // Extract avcC description bytes (skip 8-byte box header)
    const trak = mp4boxfile.getTrackById(videoTrack.id);
    const entry = trak?.mdia?.minf?.stbl?.stsd?.entries?.[0];
    const box = entry?.avcC || entry?.hvcC || entry?.vpcC;
    let description;
    if (box) {
      const stream = new DataStream(undefined, 0, DataStream.BIG_ENDIAN);
      box.write(stream);
      description = new Uint8Array(stream.buffer, 8);
    }

    const canvas = new OffscreenCanvas(OUT_W, OUT_H);
    const ctx = canvas.getContext('2d', { alpha: false });
    const pendingBlobs = [];
    let posted = 0;

    const decoder = new VideoDecoder({
      output: frame => {
        const i = Math.max(0, Math.round((frame.timestamp / 1e6) * FPS));
        // Keep the opening frame and final frame; skip intermediate frames when STEP > 1
        const isEdge = i === 0 || i >= samples.length - 2;
        if (STEP > 1 && !isEdge && i % STEP !== 0) {
          frame.close();
          return;
        }
        ctx.drawImage(frame, 0, 0, OUT_W, OUT_H);
        frame.close();
        const p = canvas
          .convertToBlob({ type: 'image/jpeg', quality: QUALITY })
          .then(blob => {
            posted += 1;
            self.postMessage({ i, blob });
          });
        pendingBlobs.push(p);
      },
      error: err => {
        self.postMessage({ err: String(err?.message || err) });
      }
    });

    decoder.configure({
      codec: videoTrack.codec,
      codedWidth: videoTrack.video.width,
      codedHeight: videoTrack.video.height,
      description,
      optimizeForLatency: false
    });

    // Feed samples in small chunks and apply mild backpressure for mobile decoders
    const CHUNK = STEP > 1 ? 16 : 32;
    for (let idx = 0; idx < samples.length; idx++) {
      const s = samples[idx];
      decoder.decode(
        new EncodedVideoChunk({
          type: s.is_sync ? 'key' : 'delta',
          timestamp: (s.cts * 1e6) / s.timescale,
          duration: (s.duration * 1e6) / s.timescale,
          data: s.data
        })
      );
      if ((idx + 1) % CHUNK === 0 && decoder.decodeQueueSize > 12) {
        await new Promise(r => setTimeout(r, 12));
      }
    }

    await decoder.flush();
    decoder.close();
    await Promise.all(pendingBlobs);
    self.postMessage({ done: true, total: posted });
  } catch (err) {
    self.postMessage({ err: String(err?.message || err) });
  }
};
