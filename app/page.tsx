import type { Metadata } from "next";
import { GameExperience } from "./GameExperience";

export const metadata: Metadata = {
  title: "Dreamer: Fractured Realms",
  description:
    "A playable WebGPU graphics showcase across three portal-linked worlds.",
};

export default function Home() {
  return <GameExperience />;
}
