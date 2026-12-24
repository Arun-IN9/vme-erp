// Plug-in registry: a fifth product is one more module file and one line here.
import type { ProductModule } from "../engine.ts";
import { tank } from "./tank.ts";
import { wall } from "./wall.ts";
import { drain } from "./drain.ts";
import { toilet } from "./toilet.ts";

export const modules: ProductModule[] = [tank, wall, drain, toilet];
export const getModule = (key: string) => modules.find(m => m.key === key) ?? tank;
