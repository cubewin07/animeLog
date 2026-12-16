// A test source for spike 0.5 that needs no website: a canvas that flashes white and an 880 Hz
// beep, both exactly on every whole second. In a good clip the flash and the beep line up.
export function createSyntheticSource({ width = 1280, height = 720, fps = 30 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const ac = new AudioContext({ sampleRate: 48000 });
  const dest = ac.createMediaStreamDestination();
  const osc = ac.createOscillator();
  osc.frequency.value = 880;
  const gain = ac.createGain();
  gain.gain.value = 0;
  osc.connect(gain).connect(dest);
  osc.start();
  const t0 = ac.currentTime + 0.25;
  for (let i = 0; i < 1800; i++) {
    gain.gain.setValueAtTime(0.4, t0 + i);
    gain.gain.setValueAtTime(0, t0 + i + 0.1);
  }

  const draw = () => {
    const t = ac.currentTime - t0;
    const flash = t >= 0 && t % 1 < 0.1;
    ctx.fillStyle = flash ? '#ffffff' : '#1b2a3a';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = flash ? '#000000' : '#ffffff';
    ctx.font = 'bold 140px system-ui, sans-serif';
    ctx.fillText(`${Math.max(0, t).toFixed(1)} s`, 80, 300);
    ctx.font = '32px system-ui, sans-serif';
    ctx.fillText('Flash and beep should line up', 80, 380);
    ctx.fillStyle = '#e0715a';
    ctx.fillRect(((Math.max(0, t) * 240) % (width + 80)) - 80, 520, 80, 80);
  };
  draw();
  const timer = setInterval(draw, 1000 / fps);
  const stream = new MediaStream([...canvas.captureStream(fps).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  ac.resume();

  return {
    stream,
    canvas,
    stop() {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      ac.close();
    },
  };
}
