import type { Metadata } from "next";
import { GameExperience } from "./GameExperience";

export const metadata: Metadata = {
  title: "Dreamer: The Gloam Coast",
  description:
    "A connected medieval WebGPU adventure across three cities, two ports and three dungeons.",
};

export default function Home() {
  return <GameExperience />;
}
