import { createRng } from "../src/sim/rng";
import { runStrategySweep } from "../src/sim/bot";
const seeds = [11, 77, 128, 512, 2048, 4096, 9001, 12345, 424242, 777001];
console.log(JSON.stringify(runStrategySweep(seeds, 8, createRng(0xc0ffee))));
