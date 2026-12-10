import { useState, type ComponentType, type ReactNode } from "react"
import { HeartPulseIcon } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * Image d'illustration avec repli : tant que le fichier n'est pas déposé dans public/images,
 * un visuel médical (dégradé + pictogramme) occupe la place, sans casser la mise en page.
 */
export function ImageMedicale({ src, alt, icone: Icone = HeartPulseIcon, className, children }: {
  src: string
  alt: string
  icone?: ComponentType<{ className?: string; "aria-hidden"?: boolean }> | null
  className?: string
  children?: ReactNode
}) {
  const [absente, setAbsente] = useState(false)
  return (
    <div className={cn("relative overflow-hidden", className)}>
      {absente ? (
        <div className="motif-medical absolute inset-0 flex items-center justify-center bg-linear-to-br from-[#22c3d6]/25 via-[#0e7490]/15 to-[#16a34a]/20" role="img" aria-label={alt}>
          {Icone && <Icone className="size-1/3 max-h-28 max-w-28 text-white/70 drop-shadow-sm" aria-hidden />}
        </div>
      ) : (
        <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setAbsente(true)} className="absolute inset-0 size-full object-cover" />
      )}
      {children}
    </div>
  )
}
