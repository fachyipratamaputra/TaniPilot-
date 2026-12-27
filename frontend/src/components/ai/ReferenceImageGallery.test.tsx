import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { AgriculturalImageReference } from '../../types';
import { ReferenceImageGallery } from './ReferenceImageGallery';

const sampleImages: AgriculturalImageReference[] = [
  {
    id: 'img-healthy',
    title: 'Daun Jeruk Sehat',
    imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/e/e9/Citrus_leaf.JPG',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:Citrus_leaf.JPG',
    sourceName: 'Wikimedia Commons',
    sourceDomain: 'upload.wikimedia.org',
    sourceTier: 'SCIENTIFIC_OPEN',
    mediaType: 'FIELD_PHOTO',
    pestOrDisease: 'Daun Jeruk Sehat (Pembanding)',
    cropName: 'Jeruk (Citrus)',
    description: 'Daun hijau merata tanpa belang kuning.',
    comparisonRole: 'HEALTHY',
    license: 'CC BY-SA 3.0',
    mimeType: 'image/jpeg',
    verified: true,
  },
  {
    id: 'img-cvpd',
    title: 'Gejala Belang Kuning HLB/CVPD',
    imageUrl: 'https://ipm.ucanr.edu/PMG/IMAGES/C/D-CI-CAND-FO.002.jpg',
    pageUrl: 'https://ipm.ucanr.edu/agriculture/citrus/huanglongbing/',
    sourceName: 'UC Statewide IPM Program',
    sourceDomain: 'ipm.ucanr.edu',
    sourceTier: 'INSTITUTIONAL',
    mediaType: 'FIELD_PHOTO',
    pestOrDisease: 'Penyakit CVPD / HLB',
    cropName: 'Jeruk (Citrus)',
    description: 'Belang kuning asimetris khas HLB/CVPD.',
    comparisonRole: 'DISEASED',
    mimeType: 'image/jpeg',
    verified: true,
  },
];

describe('ReferenceImageGallery', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders images inline with captions, badges, source links, and educational disclaimer', () => {
    render(<ReferenceImageGallery images={sampleImages} />);

    expect(screen.getByRole('img', { name: 'Daun Jeruk Sehat' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Gejala Belang Kuning HLB/CVPD' })).toBeTruthy();
    expect(screen.getByText('Sehat (Pembanding)')).toBeTruthy();
    expect(screen.getByText('Gejala Penyakit')).toBeTruthy();
    expect(screen.getAllByText('Foto Lapangan').length).toBe(2);
    expect(screen.getAllByRole('link', { name: /Buka Referensi/i }).length).toBe(2);
    expect(screen.getByText(/bukan bukti diagnosis pasti/i)).toBeTruthy();
    // Raw image URLs must NOT be printed as text substitutes
    expect(document.body.textContent ?? '').not.toContain('D-CI-CAND-FO.002.jpg');
  });

  it('shows friendly fallback card with source link when image fails to load', () => {
    render(<ReferenceImageGallery images={[sampleImages[1]]} />);

    const img = screen.getByRole('img', { name: 'Gejala Belang Kuning HLB/CVPD' });
    fireEvent.error(img);

    expect(screen.getByText(/Gambar referensi belum dapat dimuat langsung/i)).toBeTruthy();
    const fallbackLink = screen.getByRole('link', { name: /Lihat di halaman sumber/i });
    expect(fallbackLink.getAttribute('href')).toBe(
      'https://ipm.ucanr.edu/agriculture/citrus/huanglongbing/',
    );
    expect(document.body.textContent ?? '').not.toContain('D-CI-CAND-FO.002.jpg');
  });

  it('distinguishes SCIENTIFIC_ILLUSTRATION + GENERAL_CROP_REFERENCE from DISEASE_SYMPTOM_REFERENCE', () => {
    const mixed: AgriculturalImageReference[] = [
      {
        ...sampleImages[0],
        id: 'illu-sugarcane',
        title: 'Saccharum officinarum - Köhler Plate',
        mediaType: 'SCIENTIFIC_ILLUSTRATION',
        referenceType: 'GENERAL_CROP_REFERENCE',
        comparisonRole: 'GENERAL',
        pestOrDisease: 'Referensi tanaman umum (bukan gejala penyakit)',
        cropName: 'Tebu (Saccharum officinarum)',
      },
      {
        ...sampleImages[1],
        referenceType: 'DISEASE_SYMPTOM_REFERENCE',
      },
    ];

    render(<ReferenceImageGallery images={mixed} />);

    expect(screen.getByText('Ilustrasi Ilmiah')).toBeTruthy();
    expect(screen.getByText('Referensi Tanaman Umum')).toBeTruthy();
    expect(screen.getByText('Foto Lapangan')).toBeTruthy();
    expect(screen.getByText('Referensi Gejala/Hama')).toBeTruthy();
  });
});
