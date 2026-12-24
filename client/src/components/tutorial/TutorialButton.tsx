import React from "react";
import { Button } from "@/components/ui/button";
import { Sparkles, HelpCircle } from "lucide-react";
import { useTutorial } from "./TutorialContext";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface TutorialButtonProps {
  tourKey?: string;
  variant?: "default" | "outline" | "secondary" | "ghost";
  size?: "default" | "sm" | "lg" | "icon";
  className?: string;
  showText?: boolean;
}

export function TutorialButton(_props: TutorialButtonProps) {
  // Hidden as requested
  return null;
}
