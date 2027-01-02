import React from 'react';
import { Link } from 'react-router-dom';
import packageJson from '../../package.json';
import { AgrowanaLogo } from '../components/common/AgrowanaLogo';
import { AppIcon } from '../components/common/AppIcon';
import { MainLayout } from '../layouts/MainLayout';
import { AGROWANA_ABOUT_CONTENT } from './aboutContent';

const notProvided = 'Belum ditambahkan.';

export const AboutPage: React.FC = () => (
  <MainLayout title="Tentang Agrowana">
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="tp-hero-card flex flex-col items-center gap-4 p-6 text-center sm:flex-row sm:text-left">
        <AgrowanaLogo size="xl" surface="light" />
        <div>
          <p className="text-[10px] font-extrabold tracking-[0.2em] text-[#DDEBD6] uppercase">
            Aplikasi Manajemen Perkebunan
          </p>
          <h1 className="mt-1 text-2xl font-black text-white">AGROWANA</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#E7F2E2]">
            {AGROWANA_ABOUT_CONTENT.description}
          </p>
        </div>
      </header>

      <section className="tp-surface-card space-y-4 p-5">
        <div className="flex items-center gap-2">
          <AppIcon name="information-circle-outline" className="text-xl text-[#245B35]" />
          <h2 className="text-base font-extrabold text-[#1F2D24]">Informasi aplikasi</h2>
        </div>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] p-4">
            <dt className="text-xs font-semibold text-[#7C887D]">Nama aplikasi</dt>
            <dd className="mt-1 text-sm font-bold text-[#1F2D24]">AGROWANA</dd>
          </div>
          <div className="rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] p-4">
            <dt className="text-xs font-semibold text-[#7C887D]">Versi aplikasi</dt>
            <dd className="mt-1 text-sm font-bold text-[#1F2D24]">v{packageJson.version}</dd>
          </div>
          <div className="rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] p-4">
            <dt className="text-xs font-semibold text-[#7C887D]">Tim pengembang</dt>
            <dd className="mt-1 text-sm font-bold text-[#1F2D24]">
              {AGROWANA_ABOUT_CONTENT.teamName ?? notProvided}
            </dd>
          </div>
          <div className="rounded-2xl border border-[#E5EBE2] bg-[#F6F8F3] p-4">
            <dt className="text-xs font-semibold text-[#7C887D]">Tahun pengembangan</dt>
            <dd className="mt-1 text-sm font-bold text-[#1F2D24]">
              {AGROWANA_ABOUT_CONTENT.developmentYear ?? 'Belum dikonfirmasi.'}
            </dd>
          </div>
        </dl>
      </section>

      <section className="tp-surface-card space-y-4 p-5">
        <div className="flex items-center gap-2">
          <AppIcon name="people-outline" className="text-xl text-[#245B35]" />
          <h2 className="text-base font-extrabold text-[#1F2D24]">Tim pengembang</h2>
        </div>

        {AGROWANA_ABOUT_CONTENT.teamPhotoUrl ? (
          <img
            src={AGROWANA_ABOUT_CONTENT.teamPhotoUrl}
            alt={`Foto ${AGROWANA_ABOUT_CONTENT.teamName ?? 'tim pengembang Agrowana'}`}
            className="max-h-80 w-full rounded-2xl object-cover"
          />
        ) : (
          <div className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#B8CBB0] bg-[#F6F8F3] p-5 text-center">
            <AppIcon name="image-outline" className="text-2xl text-[#7C887D]" />
            <p className="text-sm text-[#7C887D]">Foto tim belum ditambahkan.</p>
          </div>
        )}

        {AGROWANA_ABOUT_CONTENT.members.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {AGROWANA_ABOUT_CONTENT.members.map((member) => (
              <article
                key={`${member.name}-${member.role}`}
                className="flex gap-3 rounded-2xl border border-[#E5EBE2] bg-white p-4"
              >
                {member.photoUrl ? (
                  <img
                    src={member.photoUrl}
                    alt={`Foto ${member.name}`}
                    className="h-14 w-14 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#EAF4E4] text-[#245B35]">
                    <AppIcon name="person-outline" className="text-2xl" />
                  </div>
                )}
                <div>
                  <h3 className="text-sm font-bold text-[#1F2D24]">{member.name}</h3>
                  <p className="text-xs font-semibold text-[#245B35]">{member.role}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#7C887D]">
                    {member.contribution}
                  </p>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="rounded-xl bg-[#F6F8F3] p-3 text-sm text-[#7C887D]">
            Nama, peran, dan kontribusi anggota tim belum ditambahkan.
          </p>
        )}
      </section>

      <Link
        to="/settings"
        className="inline-flex items-center gap-2 rounded-xl px-1 py-2 text-sm font-bold text-[#245B35] hover:underline"
      >
        <AppIcon name="arrow-back-outline" />
        Kembali ke Pengaturan
      </Link>
    </div>
  </MainLayout>
);
