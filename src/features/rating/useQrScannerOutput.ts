import { useCallback, useRef } from 'react';
import { Platform } from 'react-native';
import {
  isScannedCode,
  useObjectOutput,
  type CameraOutput,
  type Point,
  type ScannedObject,
  type ScannedObjectType,
} from 'react-native-vision-camera';

/**
 * A VisionCamera output that reports QR codes in view: their text, and where
 * their corners are so the screen can draw on top of the code.
 *
 * - iOS: VisionCamera's own object output (Apple's AVFoundation scanner).
 *   Corners are in camera space (0…1); the Camera ref converts them to view
 *   points.
 * - Android: that output does not exist there ("CameraObjectOutput is not
 *   available on Android!"), so the ML Kit add-on
 *   react-native-vision-camera-barcode-scanner is used. Corners are pixels of
 *   the upright analysis image. The add-on is not linked on iOS
 *   (react-native.config.js) and must never be required there: its module
 *   creates its native object on import.
 *
 * Both inputs below are module constants on purpose — the hooks rebuild the
 * output whenever their `types` / `barcodeFormats` array changes identity.
 */
export type QrRead = {
  value: string;
  /** The code's corners, in `space`. May be empty. */
  corners: Point[];
  space:
    | { kind: 'camera' }
    | { kind: 'image'; width: number; height: number };
};

type OnRead = (read: QrRead) => void;

const IOS_TYPES: ScannedObjectType[] = ['qr'];

function useIosQrOutput(onRead: OnRead): CameraOutput {
  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;

  const onObjectsScanned = useCallback((objects: ScannedObject[]) => {
    for (const object of objects) {
      if (isScannedCode(object) && object.value) {
        onReadRef.current({
          value: object.value,
          corners: object.cornerPoints ?? [],
          space: { kind: 'camera' },
        });
        return;
      }
    }
  }, []);

  return useObjectOutput({ types: IOS_TYPES, onObjectsScanned });
}

/** The add-on asks CameraX for about this much when it is free to choose. */
const ANDROID_DEFAULT_RESOLUTION = { width: 1280, height: 720 };

function makeAndroidQrOutput() {
  // Android only — see above.
  const { useBarcodeScannerOutput } =
    require('react-native-vision-camera-barcode-scanner') as typeof import('react-native-vision-camera-barcode-scanner');
  const FORMATS: import('react-native-vision-camera-barcode-scanner').TargetBarcodeFormat[] =
    ['qr-code'];

  return function useAndroidQrOutput(onRead: OnRead): CameraOutput {
    const onReadRef = useRef(onRead);
    onReadRef.current = onRead;
    const outputRef = useRef<CameraOutput | null>(null);

    const output = useBarcodeScannerOutput({
      barcodeFormats: FORMATS,
      onBarcodeScanned(barcodes) {
        for (const barcode of barcodes) {
          const value = barcode.rawValue ?? barcode.displayValue;
          if (!value) continue;
          // ML Kit reports points in the image rotated upright. The app is
          // portrait-only, so upright is the sensor size turned to portrait.
          const res = outputRef.current?.currentResolution ?? ANDROID_DEFAULT_RESOLUTION;
          onReadRef.current({
            value,
            corners: barcode.cornerPoints ?? [],
            space: {
              kind: 'image',
              width: Math.min(res.width, res.height),
              height: Math.max(res.width, res.height),
            },
          });
          return;
        }
      },
      onError(error) {
        console.warn('[RateScan] barcode scanner error:', error);
      },
    });
    outputRef.current = output;
    return output;
  };
}

export const useQrScannerOutput: (onRead: OnRead) => CameraOutput =
  Platform.OS === 'android' ? makeAndroidQrOutput() : useIosQrOutput;
