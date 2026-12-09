import { useState } from "react";
import { FlowStep, StartStep, WelcomeStep, type StepProps } from "./OnboardingSteps";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface Props extends StepProps {
  open: boolean;
}

const STEPS = [
  { title: "Descomprime muchos zips, sin desorden", description: "Esto es lo que hace la aplicación por ti." },
  { title: "Así de simple", description: "Tres pasos, siempre en el mismo orden." },
  { title: "Todo listo para empezar", description: "Elige dónde guardar y, si quieres, practica con un ejemplo." },
];

function Dots({ step }: { step: number }) {
  return (
    <div className="flex items-center gap-1.5" role="presentation">
      {STEPS.map((s, i) => (
        <span key={s.title} aria-hidden className={cn("h-1.5 rounded-full bg-muted transition-all duration-300", i === step ? "w-6 bg-primary" : "w-1.5", i < step && "bg-primary/40")} />
      ))}
    </div>
  );
}

function Body({ step, ...props }: StepProps & { step: number }) {
  if (step === 0) return <WelcomeStep />;
  if (step === 1) return <FlowStep />;
  return <StartStep {...props} />;
}

/** Bienvenida de la primera vez: qué hace la app, cómo se usa y cómo practicar. */
export function Onboarding({ open, ...props }: Props) {
  const [step, setStep] = useState(0);
  const last = step === STEPS.length - 1;
  const { title, description } = STEPS[step];

  return (
    <Dialog open={open} onOpenChange={(o) => !o && props.onFinish(false)}>
      <DialogContent showCloseButton={false} className="max-w-2xl gap-5 sm:max-w-2xl">
        <DialogHeader>
          <p className="text-xs font-medium text-primary tabular-nums">
            Paso {step + 1} de {STEPS.length}
          </p>
          <DialogTitle className="text-xl text-balance">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div key={step} className="animate-rise">
          <Body step={step} {...props} />
        </div>
        <div className="flex items-center justify-between gap-3 border-t pt-4">
          <Dots step={step} />
          <div className="flex items-center gap-2">
            {!last && (
              <Button variant="ghost" onClick={() => props.onFinish(false)}>
                Saltar
              </Button>
            )}
            {step > 0 && (
              <Button variant="outline" onClick={() => setStep(step - 1)}>
                Atrás
              </Button>
            )}
            {!last && <Button onClick={() => setStep(step + 1)}>Siguiente</Button>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
