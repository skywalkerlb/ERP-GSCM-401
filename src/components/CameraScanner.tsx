import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { cameraGuideCrop, createCameraGuideDecoder, createCameraScanConfirmation } from '@/lib/cameraBarcode';
import { Alert } from './Alert';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { TextField } from './TextField';

export interface CameraScannerProps {
  open: boolean;
  onClose: () => void;
  /** Called with each decoded Code 128 value. */
  onScan: (code: string) => void;
  title?: string;
  /** Keep the camera open after a scan (for counting many items). Defaults to false: the dialog closes after one scan. */
  continuous?: boolean;
}

type Phase = 'starting' | 'scanning' | 'error';

function explain(err: unknown): string {
  const name = err instanceof DOMException || err instanceof Error ? err.name : '';
  if (!window.isSecureContext) return 'Camera scanning needs a secure connection. Open the app over HTTPS, then try again.';
  if (!navigator.mediaDevices?.getUserMedia) return 'This browser cannot open the camera. Try Safari, Chrome or Edge, or type the code instead.';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera access is blocked. Allow the camera for this site in your browser settings, then choose Try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found on this device. Type the code instead.';
  if (name === 'NotReadableError') return 'The camera is in use by another app. Close it, then choose Try again.';
  return 'The camera could not start. Choose Try again, or type the code instead.';
}

const scanIntervalMs = 100;

/** Scans Code 128 barcodes with the back camera (ZXing). Works on iOS Safari over HTTPS. */
export function CameraScanner({ open, onClose, onScan, title = 'Scan a barcode', continuous = false }: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const handlers = useRef({ onScan, onClose, continuous });
  handlers.current = { onScan, onClose, continuous };
  const finished = useRef(false);

  const [phase, setPhase] = useState<Phase>('starting');
  const [error, setError] = useState('');
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [manual, setManual] = useState('');

  const handleCode = useCallback((code: string) => {
    if (finished.current) return;
    const single = !handlers.current.continuous;
    finished.current = single;
    navigator.vibrate?.(40);
    handlers.current.onScan(code);
    if (single) handlers.current.onClose();
  }, []);

  useEffect(() => {
    if (!open) return;
    if (!videoRef.current || !guideRef.current) return;
    const video = videoRef.current;
    const guide = guideRef.current;
    let cancelled = false;
    let stream: MediaStream | undefined;
    let videoFrame: number | undefined;
    let timer: number | undefined;
    let lastFrameTime = -Infinity;
    let lastVideoTime = -1;
    finished.current = false;
    setPhase('starting');
    setError('');
    setTorchAvailable(false);
    setTorchOn(false);

    function stop() {
      if (videoFrame !== undefined) video.cancelVideoFrameCallback?.(videoFrame);
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      if (stream && video.srcObject === stream) video.srcObject = null;
      trackRef.current = null;
    }

    async function start() {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError(explain(null));
        setPhase('error');
        return;
      }
      try {
        const canvas = document.createElement('canvas');
        const canvasContext = canvas.getContext('2d', { willReadFrequently: true });
        if (!canvasContext) throw new Error('Camera canvas is unavailable');
        const context = canvasContext;
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();
        if (cancelled) return;
        const track = stream.getVideoTracks()[0] ?? null;
        trackRef.current = track;
        const caps = track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
        setTorchAvailable(Boolean(caps?.torch));
        setPhase('scanning');

        const decode = createCameraGuideDecoder();
        const confirm = createCameraScanConfirmation();

        function schedule() {
          if (cancelled || finished.current) return;
          if (typeof video.requestVideoFrameCallback === 'function') {
            videoFrame = video.requestVideoFrameCallback(scan);
          } else {
            timer = window.setTimeout(() => scan(performance.now()), scanIntervalMs);
          }
        }

        function scan(now: number) {
          if (cancelled || finished.current) return;
          if (now - lastFrameTime >= scanIntervalMs && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
            && video.currentTime !== lastVideoTime) {
            const crop = cameraGuideCrop(video.videoWidth, video.videoHeight, video.getBoundingClientRect(), guide.getBoundingClientRect());
            if (crop.width > 1 && crop.height > 1) {
              lastFrameTime = now;
              lastVideoTime = video.currentTime;
              if (canvas.width !== crop.width) canvas.width = crop.width;
              if (canvas.height !== crop.height) canvas.height = crop.height;
              let code: string | null;
              try {
                context.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
                code = confirm(decode(context.getImageData(0, 0, crop.width, crop.height)));
              } catch (err) {
                stop();
                setError(explain(err));
                setPhase('error');
                return;
              }
              if (code) handleCode(code);
            }
          }
          schedule();
        }

        schedule();
      } catch (err) {
        if (cancelled) return;
        stop();
        setError(explain(err));
        setPhase('error');
      }
    }
    void start();

    return () => {
      cancelled = true;
      stop();
    };
  }, [open, attempt, handleCode]);

  async function toggleTorch() {
    const track = trackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchAvailable(false);
    }
  }

  function submitManual(e: FormEvent) {
    e.preventDefault();
    const code = manual.trim();
    if (!code) return;
    setManual('');
    handleCode(code);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description="Center one barcode in the guide. Move closer until it fills most of the guide."
      initialFocusRef={closeRef}
      footer={
        <>
          {torchAvailable && (
            <Button icon={torchOn ? 'torchOff' : 'torch'} onClick={toggleTorch} aria-pressed={torchOn}>
              {torchOn ? 'Turn light off' : 'Turn light on'}
            </Button>
          )}
          <Button ref={closeRef} variant="ghost" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="gz-camera">
        <video ref={videoRef} className="gz-camera__video" playsInline muted aria-label="Camera preview" />
        <div ref={guideRef} className="gz-camera__frame" hidden={phase !== 'scanning'} aria-hidden="true" />
        {phase === 'starting' && <div className="gz-camera__status text-body-sm">Starting the camera</div>}
      </div>
      {phase === 'error' && (
        <div className="gz-camera__error">
          <Alert tone="warning" title="Camera not available" action={<Button size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
            {error}
          </Alert>
        </div>
      )}
      <form className="gz-camera__manual" onSubmit={submitManual}>
        <TextField label="Or type the code" value={manual} onChange={(e) => setManual(e.target.value)} autoComplete="off" />
        <Button type="submit" disabled={!manual.trim()}>
          Use code
        </Button>
      </form>
    </Dialog>
  );
}
