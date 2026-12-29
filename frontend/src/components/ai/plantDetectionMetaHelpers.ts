import type { PlantDetection, PlantDetectionUploadResponse } from '../../types';

export function mergeDetectionUploadResponse(result: PlantDetectionUploadResponse): PlantDetection {
  const analysis = result.analysis;
  return {
    ...result.detection,
    possibleCauses: result.possibleCauses,
    limitations: result.limitations,
    signedImageUrl: result.signedImageUrl,
    ...(analysis
      ? {
          imageQuality: analysis.imageQuality,
          needsRetake: analysis.needsRetake,
          retakeGuidance: analysis.retakeGuidance,
          detectedCropType: analysis.detectedCropType,
          needsCropInfo: analysis.needsCropInfo,
          cropInfoPrompt: analysis.cropInfoPrompt,
          visualCondition: analysis.visualCondition,
          confidenceLevel: analysis.confidenceLevel,
          confidenceRationale: analysis.confidenceRationale,
        }
      : {}),
    references: result.references ?? result.detection.references ?? [],
    recommendedActions: result.recommendedActions ?? result.detection.recommendedActions ?? [],
    ragMeta: result.ragMeta ?? result.detection.ragMeta ?? null,
  };
}

export function getDetectionBadgeInfo(det: PlantDetection): { label: string; color: string } {
  if (det.imageQuality === 'NOT_A_PLANT') {
    return { label: 'Bukan Tanaman', color: 'danger' };
  }
  if (det.needsRetake || det.imageQuality === 'UNCLEAR') {
    return { label: 'Perlu Foto Ulang', color: 'danger' };
  }
  if (
    det.ragMeta &&
    !det.ragMeta.found &&
    det.ragMeta.limitationMessage &&
    /tidak tampak gejala|tidak tampak indikasi/i.test(det.ragMeta.limitationMessage)
  ) {
    return { label: 'Tampak Sehat', color: 'success' };
  }
  return { label: 'Indikasi Awal', color: 'warning' };
}
