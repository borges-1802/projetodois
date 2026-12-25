import { unstable_rethrow } from "next/navigation";
import { danger } from "./notice";

export const NO_ANSWER = danger("Sem resposta do servidor", "Confira a conexão e tente de novo.");
export const NO_ANSWER_KEPT = danger("Sem resposta do servidor", "O que você escreveu continua aqui.");

export async function guard<T>(task: () => Promise<T>, failure: T): Promise<T> {
  try {
    return await task();
  } catch (error) {
    unstable_rethrow(error);
    return failure;
  }
}
