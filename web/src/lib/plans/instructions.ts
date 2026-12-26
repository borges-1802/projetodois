// UC41 (#136): o que a pessoa cola na IA junto com o plano dela. O exemplo passa pelo contrato num teste.

export const EXAMPLE_PLAN = String.raw`{
  "schema_version": 1,
  "title": "Física 1, P1",
  "notes": "Estudar na ordem. Simulado na véspera.",
  "blocks": [
    {
      "code": "1",
      "title": "Cinemática",
      "section": "P1",
      "priority": "max",
      "materials": "Apostila, cap. 1",
      "subblocks": [
        { "code": "1.1", "title": "Velocidade média", "details": "Usar $v = \\frac{\\Delta s}{\\Delta t}$.", "estimated_minutes": 20, "status": "done" },
        { "code": "1.2", "title": "Lançamento oblíquo", "details": "Decompor $v_0$ com $\\theta$.", "estimated_minutes": 40, "status": "studying" },
        { "code": "1.3", "title": "Movimento relativo", "optional": true }
      ]
    },
    { "code": "2", "title": "Lista de revisão", "estimated_minutes": 60, "counts_progress": false }
  ]
}`;

export const AI_INSTRUCTIONS = String.raw`Converta o meu plano de estudo para JSON, no formato abaixo. Entregue o JSON como um arquivo .json para baixar. Se não puder criar arquivos, responda só com o JSON em um único bloco de código. Nos dois casos, inteiro, sem comentários e sem resumir a lista.

FORMATO
Plano: schema_version (sempre 1), title, notes (opcional), blocks (lista).
Bloco: title; opcionais: code, section (ex.: "P1"), priority ("max", "high" ou "normal"), estimated_minutes (número inteiro), materials, notes, counts_progress (false = bloco de apoio, fora do progresso), status, subblocks (lista).
Sub-bloco: title; opcionais: code, details, priority, optional, estimated_minutes, status.
Não invente outros campos. Se não souber um valor, deixe o campo de fora.

LIMITES
Até 50 blocos e 500 sub-blocos. Título com até 200 caracteres, code com 20, section com 60, notes do plano com 20.000 e os outros textos com 2.000. Tudo em texto puro, com o título em uma linha só.

REGRAS
1. Mantenha a ordem do plano. A posição vem da ordem no arquivo.
2. Progresso: "[x]" ou "concluído" vira "status": "done". "Estudado, a confirmar" vira "studying". Não marque nada que não esteja escrito no plano.
3. optional só quando o plano diz que o item não conta no total. A palavra "complementar" sozinha não basta.
4. Só há dois níveis. O que estiver abaixo de um sub-bloco vira texto em details.
5. Cronograma, simulados, método e critérios vão em notes do plano.
6. Revisão que repete assuntos já listados vira um bloco com "counts_progress": false, para não contar em dobro.
7. Prefira um plano por prova (P1, P2, P3). Se o meu for do semestre inteiro, use section para separar.
8. Fórmulas em LaTeX entre $ e $, com todas as barras dobradas: $\\theta$, nunca $\theta$.
9. Só use o campo id se ele já estiver no JSON que eu enviar. Nesse caso, mantenha cada id no mesmo item e nunca crie um novo.

EXEMPLO
${EXAMPLE_PLAN}

MEU PLANO
`;
