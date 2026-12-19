import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export default function Dialog({
  className,
  title,
  children,
  dismiss,
}: {
  className?: string
  title: string
  children: ReactNode
  dismiss: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return (
    <dialog
      className={className}
      ref={dialog}
      aria-labelledby="modal-title"
      onCancel={dismiss}
      onClick={(e) => {
        if (e.target === dialog.current) dismiss()
      }}
    >
      <div className="dialog-inner">
        <div className="dialog-heading">
          <h2 id="modal-title">{title}</h2>
          <button className="icon" aria-label="Close" onClick={dismiss}>
            <X size={22} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
