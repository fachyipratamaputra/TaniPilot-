import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { COLLECTIONS } from '../firestore/collections';
import { decodeDoc, definedOnly, encodeJson, now, uniqueKeys } from '../firestore/codec';
import type { UserProfile } from '../firestore/entities';
import { FirestoreService } from '../firestore/firestore.service';
import { BaseRepository } from './base.repository';

export interface ProfilePatch {
  fullName?: string;
  phone?: string | null;
  avatarUrl?: string | null;
  preferences?: unknown;
}

const NOT_FOUND = 'Profil pengelola kebun tidak ditemukan.';

@Injectable()
export class UsersRepository extends BaseRepository {
  constructor(firestore: FirestoreService) {
    super(firestore);
  }

  get isConnected(): boolean {
    return this.firestore.isConnected();
  }

  /** Upsert profil dari sesi Supabase terverifikasi. Email tetap unik lewat unique_keys. */
  async upsertFromIdentity(identity: {
    id: string;
    email: string;
    fullName?: string;
    fallbackName: string;
  }): Promise<UserProfile> {
    this.requireOwnerId(identity.id);
    const userRef = this.ref(COLLECTIONS.users, identity.id);
    const fullName = identity.fullName?.trim();

    // Jalur cepat: dipanggil di setiap request, jadi hindari transaksi bila tidak ada perubahan.
    const current = await this.findById<UserProfile>(COLLECTIONS.users, identity.id);
    if (current && current.email === identity.email && (!fullName || current.fullName === fullName)) {
      return current;
    }

    return this.db.runTransaction(async (tx) => {
      const existing = await this.findById<UserProfile>(COLLECTIONS.users, identity.id, tx);
      const emailRef = this.ref(COLLECTIONS.uniqueKeys, uniqueKeys.userEmail(identity.email));
      const emailKey = await tx.get(emailRef);
      if (emailKey.exists && emailKey.data()!.refId !== userRef.id) {
        throw new ConflictException('Email sudah terdaftar pada akun lain.');
      }

      const timestamp = now();
      const profile: UserProfile = existing
        ? {
            ...existing,
            email: identity.email,
            fullName: fullName || existing.fullName,
            updatedAt: timestamp,
          }
        : {
            id: userRef.id,
            email: identity.email,
            fullName: identity.fallbackName,
            phone: null,
            role: 'ORCHARD_MANAGER',
            avatarUrl: null,
            preferences: null,
            createdAt: timestamp,
            updatedAt: timestamp,
          };

      if (existing && existing.email !== identity.email) {
        tx.delete(this.ref(COLLECTIONS.uniqueKeys, uniqueKeys.userEmail(existing.email)));
      }
      tx.set(emailRef, { refId: userRef.id });
      tx.set(userRef, { ...profile, preferences: encodeJson(profile.preferences) });
      return profile;
    });
  }

  async getProfile(ownerId: string): Promise<UserProfile> {
    this.requireOwnerId(ownerId);
    const profile = await this.findById<UserProfile>(COLLECTIONS.users, ownerId);
    if (!profile) throw new NotFoundException(NOT_FOUND);
    return profile;
  }

  async updateProfile(ownerId: string, patch: ProfilePatch): Promise<UserProfile> {
    this.requireOwnerId(ownerId);
    const ref = this.ref(COLLECTIONS.users, ownerId);
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists) throw new NotFoundException(NOT_FOUND);
      const changes = {
        ...definedOnly({
          fullName: patch.fullName,
          phone: patch.phone,
          avatarUrl: patch.avatarUrl,
          preferences: patch.preferences === undefined ? undefined : encodeJson(patch.preferences),
        }),
        updatedAt: now(),
      };
      tx.update(ref, changes);
      return decodeDoc<UserProfile>({ ...snapshot.data()!, ...changes });
    });
  }
}
