import { samplesToDb } from './volume.js'

/**
 * Opens the microphone and returns { read(): dB level, stop() }.
 * Audio is only measured in memory: it is never recorded, uploaded, or played back
 * (the analyser is not connected to the speakers).
 * Throws Error('mic-denied') or Error('mic-unavailable').
 */
export async function startMic() {
  const devices = navigator.mediaDevices
  const AudioCtx = window.AudioContext ?? window.webkitAudioContext
  if (!devices?.getUserMedia || !AudioCtx) throw new Error('mic-unavailable')

  let stream
  try {
    // raw levels: automatic gain would hide a trainee speaking too quietly
    stream = await devices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
  } catch (e) {
    throw new Error(e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'mic-denied' : 'mic-unavailable')
  }

  const stopTracks = () => stream.getTracks().forEach(track => track.stop())
  let ctx
  try {
    ctx = new AudioCtx()
    if (ctx.state === 'suspended') await ctx.resume()
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    ctx.createMediaStreamSource(stream).connect(analyser)
    const buffer = new Float32Array(analyser.fftSize)
    return {
      read() {
        analyser.getFloatTimeDomainData(buffer)
        return samplesToDb(buffer)
      },
      stop() {
        stopTracks()
        ctx.close().catch(() => {})
      },
    }
  } catch {
    stopTracks()
    ctx?.close().catch(() => {})
    throw new Error('mic-unavailable')
  }
}
