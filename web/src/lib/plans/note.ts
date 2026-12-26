export const NOTE_MAX = 10_000;

// Texto colado pode trazer caracteres de controle, que o banco recusa. A quebra de linha do Windows vira a comum.
export const cleanNote = (body: string) => body.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g, "");
