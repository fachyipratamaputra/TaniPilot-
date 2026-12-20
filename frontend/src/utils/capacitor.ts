import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';

export interface CapturedPlantPhoto {
  dataUrl: string;
  format: string;
  source: 'camera' | 'gallery';
}

export async function capturePlantPhoto(
  mode: 'camera' | 'gallery',
): Promise<CapturedPlantPhoto> {
  const source = mode === 'camera' ? CameraSource.Camera : CameraSource.Photos;
  const photo = await Camera.getPhoto({
    quality: 85,
    allowEditing: false,
    resultType: CameraResultType.DataUrl,
    source,
  });

  if (!photo.dataUrl) {
    throw new Error('Gambar tidak tersedia dari perangkat.');
  }

  return {
    dataUrl: photo.dataUrl,
    format: photo.format,
    source: mode,
  };
}

export function getPlatformInfo() {
  return {
    platform: Capacitor.getPlatform(),
    isNative: Capacitor.isNativePlatform(),
  };
}
