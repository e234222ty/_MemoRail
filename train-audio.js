(() => {
  'use strict';

  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;

  const scriptUrl = document.currentScript.src;
  const audioPaths = {
    rolling: 'audio/MemoRail_Steam_Rolling_Loop.wav',
    railJoint: 'audio/MemoRail_Rail_Joint_Double.wav',
    arrival: 'audio/MemoRail_Steam_Train_Loop.wav'
  };
  const buffers = new Map();
  const loading = new Set();
  const cruiseGain = 0.52;
  const maximumSpeedRatio = 1.25;
  const motionTimeConstant = 0.075;
  const stopFadeSeconds = 0.035;

  let context;
  let voice;
  let speedRatio = 0;

  async function readAudio(audioPath) {
    const audioUrl = new URL(audioPath, scriptUrl);
    if (audioUrl.protocol === 'file:') {
      const file = await window.MemoRailLocalFiles.getFile(audioPath);
      return file.arrayBuffer();
    }
    const response = await fetch(audioUrl);
    if (!response.ok) throw new Error(`Audio request failed (${response.status})`);
    return response.arrayBuffer();
  }

  function activate() {
    try {
      context ??= new Context();
    } catch (error) {
      console.warn('MemoRail running audio could not be initialized.', error);
      return;
    }
    if (context.state !== 'running') context.resume().catch(() => {});
    for (const [track, path] of Object.entries(audioPaths)) {
      if (buffers.has(track) || loading.has(track)) continue;
      loading.add(track);
      readAudio(path)
        .then(bytes => context.decodeAudioData(bytes))
        .then(decoded => { buffers.set(track, decoded); })
        .catch(error => { console.warn('MemoRail audio could not be loaded.', path, error); })
        .finally(() => { loading.delete(track); });
    }
  }

  function stop() {
    speedRatio = 0;
    if (!voice) return;

    const { source, gain } = voice;
    voice = null;
    const now = context.currentTime;
    gain.gain.setTargetAtTime(0, now, stopFadeSeconds / 6);
    source.stop(now + stopFadeSeconds);
  }

  function setSpeed(ratio, isArrivalVideo = false) {
    if (document.hidden || !(ratio > 0)) {
      stop();
      return;
    }
    const track = isArrivalVideo ? 'arrival' : 'rolling';
    if (voice && voice.track !== track) stop();
    const buffer = buffers.get(track);
    if (!buffer || context.state !== 'running') return;

    const nextRatio = Math.min(ratio, maximumSpeedRatio);
    if (nextRatio === speedRatio) return;
    speedRatio = nextRatio;
    const now = context.currentTime;
    const playbackRate = 0.55 + 0.45 * speedRatio;
    const volume = cruiseGain * Math.pow(Math.min(speedRatio, 1), 1.4);

    if (!voice) {
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.loop = true;
      source.playbackRate.value = playbackRate;
      gain.gain.value = 0;
      source.connect(gain);
      gain.connect(context.destination);
      source.addEventListener('ended', () => {
        source.disconnect();
        gain.disconnect();
      }, { once: true });
      voice = { source, gain, track };
      source.start();
    }

    voice.source.playbackRate.setTargetAtTime(playbackRate, now, motionTimeConstant);
    voice.gain.gain.setTargetAtTime(volume, now, motionTimeConstant);
  }

  function playRailJoint() {
    const railJoint = buffers.get('railJoint');
    if (!railJoint || voice?.track !== 'rolling' || context.state !== 'running') return;

    const source = context.createBufferSource();
    source.buffer = railJoint;
    source.playbackRate.value = 0.8 + 0.2 * speedRatio;
    source.connect(voice.gain);
    source.addEventListener('ended', () => source.disconnect(), { once: true });
    source.start();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
  });
  window.addEventListener('pagehide', stop);
  window.MemoRailTrainAudio = Object.freeze({ activate, setSpeed, playRailJoint, stop });
})();
