export function ConfidenceIndicator({ score }: { score: number }) {
  return (
    <span
      className="text-xs text-slate-600 whitespace-nowrap"
      title="Lower of the model rating and website coverage"
    >
      {Math.round(score * 100)}% confidence
    </span>
  );
}
