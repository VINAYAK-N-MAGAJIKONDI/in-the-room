import type { TherapistProfile } from '../../shared/types';

const STORAGE_KEY = 'in_the_room_workspace_id';
const THERAPIST_KEY = 'in_the_room_therapist';

export function getWorkspaceId(): string {
  let id = localStorage.getItem(STORAGE_KEY);
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    id = crypto.randomUUID();
    localStorage.setItem(STORAGE_KEY, id);
  }
  return id;
}

export function setWorkspaceId(id: string): void {
  localStorage.setItem(STORAGE_KEY, id);
}

export function resetWorkspaceId(): string {
  const id = crypto.randomUUID();
  localStorage.setItem(STORAGE_KEY, id);
  return id;
}

export function getStoredTherapist(): TherapistProfile | null {
  const raw = localStorage.getItem(THERAPIST_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as TherapistProfile;
  } catch {
    return null;
  }
}

export function setStoredTherapist(therapist: TherapistProfile): void {
  localStorage.setItem(THERAPIST_KEY, JSON.stringify(therapist));
}

export function clearStoredTherapist(): void {
  localStorage.removeItem(THERAPIST_KEY);
}
