import { unstable_rethrow } from "next/navigation";

export const NO_ANSWER = "Sem resposta do servidor. Confira a conexão e tente de novo.";
export const NO_ANSWER_KEPT = "Sem resposta do servidor. O que você escreveu continua aqui.";

export async function guard<T>(task: () => Promise<T>, failure: T): Promise<T> {
  try {
    return await task();
  } catch (error) {
    unstable_rethrow(error);
    return failure;
  }
}
