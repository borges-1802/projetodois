import { createElement, Fragment, type ReactNode } from "react";
import { splitMath, type MathNode } from "@/lib/math/latex";

const draw = (nodes: MathNode[]): ReactNode[] =>
  nodes.map(({ tag, attrs, text, children }, index) => createElement(tag, { key: index, ...attrs }, text ?? draw(children ?? [])));

// Texto puro do plano ou da anotação, com as fórmulas desenhadas pelo navegador (MathML). Nada vira HTML.
export function MathText({ text }: { text: string }) {
  return splitMath(text).map((part, index) =>
    "text" in part ? (
      <Fragment key={index}>{part.text}</Fragment>
    ) : (
      createElement("math", { key: index, ...(part.display && { display: "block", className: "my-3 text-xl" }) }, createElement("mrow", null, ...draw(part.math)))
    ),
  );
}

// Várias linhas. Fórmula mais larga que a tela rola dentro do próprio texto.
export function RichText({ text }: { text: string }) {
  return (
    <div className="overflow-x-auto whitespace-pre-line wrap-anywhere">
      <MathText text={text} />
    </div>
  );
}
