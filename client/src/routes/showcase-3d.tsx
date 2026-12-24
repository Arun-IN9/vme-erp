import { createFileRoute } from "@tanstack/react-router";
import React, { useMemo } from "react";
import { ClientShowcase3D } from "@/components/configurator/client-showcase-3d";
import { wall } from "@/lib/products/wall";
import { run } from "@/lib/engine";

export const Route = createFileRoute("/showcase-3d")({
  head: () => ({
    meta: [
      { title: "3D Precast Compound Wall Showcase · Client Presentation" },
      { name: "description", content: "Interactive 3D Precast Boundary Wall Showcase with real topography, green grass, and architectural walkthrough." },
    ],
  }),
  component: PublicShowcase3DPage,
});

export default function PublicShowcase3DPage() {
  // Parse URL search params
  const searchParams = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
  const dataParam = searchParams.get("data");
  const projectParam = searchParams.get("project");

  const parsedConfig = useMemo(() => {
    if (dataParam) {
      try {
        const decoded = JSON.parse(atob(decodeURIComponent(dataParam)));
        return decoded;
      } catch (e) {
        console.error("Failed to parse 3D showcase data param", e);
      }
    }
    return null;
  }, [dataParam]);

  const inputs = useMemo(() => {
    if (parsedConfig) {
      return {
        ...wall.defaults,
        length: Number(parsedConfig.length) || 50000,
        height: Number(parsedConfig.height) || 2400,
        spacing: Number(parsedConfig.spacing) || 6820,
        grade: parsedConfig.grade || "M40",
        finish: parsedConfig.finish || "Coping cap",
        baysConfig: parsedConfig.baysConfig || "[]",
      };
    }
    return {
      ...wall.defaults,
      length: 50000,
      height: 2400,
      spacing: 6820,
      finish: "Coping cap",
      grade: "M40",
    };
  }, [parsedConfig]);

  const runResult = useMemo(() => {
    return run(wall, inputs);
  }, [inputs]);

  const projectMeta = useMemo(() => {
    return {
      project_name: parsedConfig?.project_name || projectParam || "Precast Compound Wall Layout",
      client: parsedConfig?.customer_name || "Valued Client",
    };
  }, [parsedConfig, projectParam]);

  return (
    <div className="w-screen h-screen overflow-hidden bg-slate-950">
      <ClientShowcase3D
        module={wall}
        inputs={inputs}
        run={runResult}
        project={projectMeta}
        className="h-screen w-screen rounded-none border-none"
        isStandalone={true}
      />
    </div>
  );
}
