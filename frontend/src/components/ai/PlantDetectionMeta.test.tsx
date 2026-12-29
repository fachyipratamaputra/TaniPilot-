import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { PlantDetection, PlantDetectionUploadResponse } from '../../types';
import { PlantDetectionMeta } from './PlantDetectionMeta';
import {
  getDetectionBadgeInfo,
  mergeDetectionUploadResponse,
} from './plantDetectionMetaHelpers';

const baseDetection: PlantDetection = {
  id: 'det-1',
  ownerId: 'user-1',
  blockId: 'blk-1',
  storagePath: 'user-1/blk-1/leaf.jpg',
  mimeType: 'image/jpeg',
  suspectedIssue: 'Kemungkinan serangan ulat peliang daun',
  visualSymptoms: ['Alur perak berkelok pada daun muda'],
  followUpAdvice: 'Periksa bagian bawah daun muda.',
  confidenceScore: null,
  confidenceNote: null,
  possibleCauses: ['Larva Phyllocnistis citrella'],
  limitations: 'Indikasi visual awal.',
  signedImageUrl: null,
  isSimulation: false,
  createdAt: new Date().toISOString(),
};

describe('PlantDetectionMeta & mergeDetectionUploadResponse', () => {
  afterEach(() => {
    cleanup();
  });

  it('preserves analysis, verified RAG references, and grounded actions from upload response', () => {
    const response: PlantDetectionUploadResponse = {
      detection: baseDetection,
      possibleCauses: ['Larva Phyllocnistis citrella'],
      limitations: 'Bukan diagnosis pasti.',
      signedImageUrl: 'https://signed.example.test/leaf.jpg',
      analysis: {
        imageQuality: 'CLEAR',
        needsRetake: false,
        retakeGuidance: null,
        detectedCropType: 'CITRUS',
        needsCropInfo: false,
        cropInfoPrompt: null,
        visualCondition: 'Daun muda tampak menggulung.',
        suspectedIssue: 'Kemungkinan serangan ulat peliang daun',
        visualSymptoms: ['Alur perak berkelok pada daun muda'],
        possibleCauses: ['Larva Phyllocnistis citrella'],
        confidenceLevel: 'MEDIUM',
        confidenceRationale: 'Pola alur perak tampak cukup jelas.',
        followUpAdvice: 'Periksa bagian bawah daun muda.',
        limitations: 'Bukan diagnosis pasti.',
      },
      references: [
        {
          id: 'citrus-leafminer-ucipm',
          title: 'Citrus Leafminer',
          source: 'UC Statewide IPM Program (UC ANR)',
          url: 'https://ipm.ucanr.edu/agriculture/citrus/citrus-leafminer/',
          documentId: 'ucipm:agriculture/citrus/citrus-leafminer',
          topic: 'pest',
          issueName: 'Penggerek / Ulat Peliang Daun Jeruk (Citrus Leafminer)',
          accessedAt: '2026-12-27',
          score: 48.1,
          matchedTerms: ['alur', 'perak', 'menggulung'],
          limitations: 'Konteks UC IPM California.',
        },
      ],
      recommendedActions: [
        {
          action: 'Hindari penyemprotan insektisida berspektrum luas yang mengganggu musuh alami.',
          sourceId: 'citrus-leafminer-ucipm',
          sourceTitle: 'Citrus Leafminer',
          sourceName: 'UC Statewide IPM Program (UC ANR)',
          sourceUrl: 'https://ipm.ucanr.edu/agriculture/citrus/citrus-leafminer/',
        },
      ],
      ragMeta: {
        found: true,
        queryUsed: 'citrus leafminer',
        totalMatched: 1,
        knowledgeBaseVersion: '1.1.0',
        limitationMessage: null,
      },
    };

    const merged = mergeDetectionUploadResponse(response);
    expect(getDetectionBadgeInfo(merged).label).toBe('Indikasi Awal');

    render(<PlantDetectionMeta detection={merged} />);
    expect(screen.getByText(/Sumber Referensi Terverifikasi \(1\)/i)).toBeTruthy();
    expect(screen.getByText(/Penggerek \/ Ulat Peliang Daun Jeruk/i)).toBeTruthy();
    expect(screen.getByText(/Hindari penyemprotan insektisida berspektrum luas/i)).toBeTruthy();
    expect(screen.getByText(/Sedang/i)).toBeTruthy();
  });

  it('shows retake guidance and danger badge for blurry or non-plant photos', () => {
    const blurry: PlantDetection = {
      ...baseDetection,
      imageQuality: 'UNCLEAR',
      needsRetake: true,
      retakeGuidance: 'Ambil foto ulang lebih dekat dengan pencahayaan merata.',
      confidenceLevel: 'UNKNOWN',
      ragMeta: {
        found: false,
        queryUsed: '',
        totalMatched: 0,
        knowledgeBaseVersion: '1.1.0',
        limitationMessage: 'Foto belum cukup jelas sehingga pencarian referensi ditunda.',
      },
    };

    expect(getDetectionBadgeInfo(blurry)).toEqual({ label: 'Perlu Foto Ulang', color: 'danger' });

    render(<PlantDetectionMeta detection={blurry} />);
    expect(screen.getByText(/Mohon Ambil Foto Ulang/i)).toBeTruthy();
    expect(screen.getByText(/Ambil foto ulang lebih dekat/i)).toBeTruthy();
    expect(screen.getByText(/Belum Dapat Dinilai/i)).toBeTruthy();
  });

  it('shows healthy status badge and crop info prompt when appropriate', () => {
    const healthy: PlantDetection = {
      ...baseDetection,
      imageQuality: 'CLEAR',
      needsRetake: false,
      needsCropInfo: true,
      cropInfoPrompt: 'Mohon konfirmasi jenis dan varietas tanaman.',
      ragMeta: {
        found: false,
        queryUsed: '',
        totalMatched: 0,
        knowledgeBaseVersion: '1.1.0',
        limitationMessage: 'Tidak tampak gejala penyakit atau hama yang signifikan pada foto ini.',
      },
    };

    expect(getDetectionBadgeInfo(healthy)).toEqual({ label: 'Tampak Sehat', color: 'success' });

    render(<PlantDetectionMeta detection={healthy} />);
    expect(screen.getByText(/Informasi Tanaman Diperlukan/i)).toBeTruthy();
    expect(screen.getByText(/Tidak tampak gejala penyakit atau hama/i)).toBeTruthy();
  });
});
