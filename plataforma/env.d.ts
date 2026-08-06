/**
 * Declaracion de los bindings del entorno de Cloudflare Workers.
 *
 * `@cloudflare/workers-types` expone `env` como `Cloudflare.Env`, una interfaz
 * global deliberadamente vacia que cada proyecto amplia con sus propios
 * bindings. Este archivo es esa ampliacion.
 *
 * NOTA: no lleva `export {}`. Un archivo de declaracion con import o export se
 * convierte en modulo, y la ampliacion de un namespace global dejaria de
 * aplicarse.
 *
 * Los bindings son OPCIONALES a proposito, y esa opcionalidad es fiel al codigo
 * real: `.openai/hosting.json` declara `"d1": null`, y `db/index.ts` comprueba
 * `if (!env.DB) throw ...` antes de usarlo. Declararlos obligatorios haria que
 * el typecheck describiera un entorno que no existe.
 *
 * TRAZA no usa base de datos todavia: `db/schema.ts` esta vacio y no hay
 * migraciones. Cuando la persistencia real entre en produccion (posterior al
 * envio a UNESCO), estos bindings pasaran a ser obligatorios en el entorno de
 * despliegue y esta declaracion debera reflejarlo.
 */

declare namespace Cloudflare {
  interface Env {
    /** Base de datos D1. Ausente mientras el prototipo persista en el dispositivo. */
    DB?: D1Database;
    /** Assets estaticos servidos por el Worker. */
    ASSETS?: Fetcher;
  }
}
