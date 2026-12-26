// Comandos LaTeX que viram um caractere só. O que não está aqui (nem no parser) faz a fórmula aparecer como texto.

const words = (list: string) => Object.fromEntries(list.trim().split(/\s+/).map((pair) => pair.split("=") as [string, string]));

export const LETTERS = words(`
  alpha=α beta=β gamma=γ delta=δ epsilon=ϵ varepsilon=ε zeta=ζ eta=η theta=θ vartheta=ϑ iota=ι kappa=κ lambda=λ mu=μ
  nu=ν xi=ξ pi=π rho=ρ sigma=σ tau=τ upsilon=υ phi=ϕ varphi=φ chi=χ psi=ψ omega=ω
  Gamma=Γ Delta=Δ Theta=Θ Lambda=Λ Xi=Ξ Pi=Π Sigma=Σ Upsilon=Υ Phi=Φ Psi=Ψ Omega=Ω
  infty=∞ emptyset=∅ varnothing=∅ partial=∂ nabla=∇ ell=ℓ hbar=ℏ Re=ℜ Im=ℑ aleph=ℵ
`);

export const OPERATORS = words(`
  cdot=⋅ times=× div=÷ pm=± mp=∓ ast=∗ star=⋆ circ=∘ bullet=∙ oplus=⊕ ominus=⊖ otimes=⊗ odot=⊙ wedge=∧ vee=∨ land=∧
  lor=∨ neg=¬ lnot=¬ cap=∩ cup=∪ setminus=∖ le=≤ leq=≤ leqslant=≤ ge=≥ geq=≥ geqslant=≥ ne=≠ neq=≠ approx=≈ equiv=≡
  sim=∼ simeq=≃ cong=≅ propto=∝ ll=≪ gg=≫ in=∈ notin=∉ ni=∋ subset=⊂ subseteq=⊆ supset=⊃ supseteq=⊇ perp=⊥ bot=⊥
  parallel=∥ mid=∣ nmid=∤ to=→ rightarrow=→ leftarrow=← leftrightarrow=↔ Rightarrow=⇒ Leftarrow=⇐ Leftrightarrow=⇔
  implies=⟹ iff=⟺ longrightarrow=⟶ mapsto=↦ uparrow=↑ downarrow=↓ forall=∀ exists=∃ nexists=∄ therefore=∴ because=∵
  angle=∠ triangle=△ ldots=… dots=… cdots=⋯ vdots=⋮ ddots=⋱ prime=′ top=⊤ vdash=⊢ models=⊨ colon=: backslash=∖
  int=∫ iint=∬ iiint=∭ oint=∮
`);

// com limites em cima e embaixo
export const BIG = words("sum=∑ prod=∏ coprod=∐ bigcup=⋃ bigcap=⋂ bigoplus=⨁ bigotimes=⨂");
export const LIMITS = new Set(["lim", "limsup", "liminf", "max", "min", "sup", "inf", "argmax", "argmin"]);

export const FUNCTIONS = new Set(
  `sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh sen tg cotg log ln lg exp det dim ker rank deg gcd arg hom
   Pr`.split(/\s+/),
);

export const DELIMITERS: Record<string, string> = {
  ...words("langle=⟨ rangle=⟩ lfloor=⌊ rfloor=⌋ lceil=⌈ rceil=⌉ lvert=| rvert=| vert=| lVert=‖ rVert=‖ Vert=‖ lbrace={ rbrace=} lbrack=[ rbrack=]"),
  "{": "{",
  "}": "}",
  "|": "‖",
};

export const ACCENTS = words("hat=^ widehat=^ tilde=~ widetilde=~ bar=¯ overline=¯ vec=→ overrightarrow=→ dot=˙ ddot=¨ check=ˇ");

export const SPACES: Record<string, string> = {
  quad: "1em",
  qquad: "2em",
  ",": "0.17em",
  ":": "0.22em",
  ";": "0.28em",
  " ": "0.25em",
  "!": "-0.17em",
};

const ALPHABET: Record<string, { upper: number; lower: number; except: Record<string, string> }> = {
  mathbb: { upper: 0x1d538, lower: 0x1d552, except: words("C=ℂ H=ℍ N=ℕ P=ℙ Q=ℚ R=ℝ Z=ℤ") },
  mathcal: { upper: 0x1d49c, lower: 0x1d4b6, except: words("B=ℬ E=ℰ F=ℱ H=ℋ I=ℐ L=ℒ M=ℳ R=ℛ e=ℯ g=ℊ o=ℴ") },
  mathbf: { upper: 0x1d400, lower: 0x1d41a, except: {} },
};
export const STYLES = new Set([...Object.keys(ALPHABET), "boldsymbol", "bm", "mathscr"]);

const ALIAS: Record<string, string> = { boldsymbol: "mathbf", bm: "mathbf", mathscr: "mathcal" };

// "R" em mathbb vira ℝ. O que não é letra fica como está.
export function styled(char: string, style: string): string {
  const { upper, lower, except } = ALPHABET[ALIAS[style] ?? style];
  if (except[char]) return except[char];
  if (/^[A-Z]$/.test(char)) return String.fromCodePoint(upper + char.charCodeAt(0) - 65);
  if (/^[a-z]$/.test(char)) return String.fromCodePoint(lower + char.charCodeAt(0) - 97);
  return char;
}
