import { useState, type ComponentType, type ReactNode } from "react"
import { HeartPulseIcon } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * Photographie avec repli : tant que le fichier n'est pas déposé dans public/images,
 * une surface neutre avec un pictogramme occupe la place, sans casser la mise en page.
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
    <div className={cn("relative overflow-hidden bg-secondary", className)}>
      {absente ? (
        <div className="absolute inset-0 flex items-center justify-center" role="img" aria-label={alt}>
          {Icone && <Icone className="size-10 text-primary/40" aria-hidden />}
        </div>
      ) : (
        <img src={src} alt={alt} decoding="async" onError={() => setAbsente(true)} className="absolute inset-0 size-full object-cover" />
      )}
      {children}
    </div>
  )
}
