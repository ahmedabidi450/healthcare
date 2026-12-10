import { useQuery } from "@tanstack/react-query"
import { requete } from "@/lib/api"
import type { Creneau, Medecin, Ordonnance, Page, PatientRest, RendezVous } from "@/lib/types"

export const usePatient = (id: string | null) =>
  useQuery({ queryKey: ["patient-rest", id], queryFn: () => requete<PatientRest>(`/api/patients/${id}`), enabled: !!id })

export const useRendezVous = (filtre: { aVenir?: boolean; page?: number; taille?: number; patientId?: string } = {}) => {
  const p = new URLSearchParams()
  if (filtre.aVenir) p.set("aVenir", "true")
  if (filtre.patientId) p.set("patientId", filtre.patientId)
  p.set("page", String(filtre.page ?? 0))
  p.set("taille", String(filtre.taille ?? 20))
  return useQuery({ queryKey: ["rendez-vous", filtre], queryFn: () => requete<Page<RendezVous>>(`/api/rendez-vous?${p}`) })
}

export const useOrdonnances = (patientId: string | null, page = 0) =>
  useQuery({
    queryKey: ["ordonnances", patientId, page],
    queryFn: () => requete<Page<Ordonnance>>(`/api/patients/${patientId}/ordonnances?page=${page}&taille=10`),
    enabled: !!patientId,
  })

export const useMedecins = () => useQuery({ queryKey: ["medecins"], queryFn: () => requete<Medecin[]>("/api/medecins"), staleTime: 10 * 60_000 })

export const useCreneaux = (medecinId: string | null, date?: string) =>
  useQuery({
    queryKey: ["creneaux", medecinId, date ?? null],
    queryFn: () => requete<Page<Creneau>>(`/api/creneaux?medecinId=${medecinId}${date ? `&date=${date}` : ""}&taille=100`),
    enabled: !!medecinId,
  })
