export interface AboutTeamMember {
  name: string;
  role: string;
  contribution: string;
  photoUrl?: string | null;
}

export interface AgrowanaAboutContent {
  description: string;
  teamName: string | null;
  teamPhotoUrl: string | null;
  developmentYear: number | null;
  members: AboutTeamMember[];
}

export const AGROWANA_ABOUT_CONTENT: AgrowanaAboutContent = {
  description:
    'AGROWANA membantu pengelola mencatat kebun dan blok, mengatur aktivitas perkebunan, memantau stok, serta mengakses bantuan AI dan informasi cuaca.',
  teamName: null,
  teamPhotoUrl: null,
  developmentYear: null,
  members: [],
};
