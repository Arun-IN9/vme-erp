import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from "react";
import { useRouterState } from "@tanstack/react-router";
import { driver, type Driver, type DriveStep } from "driver.js";
import "./driver-theme.css";
import { AnimatedHandPointer, type HandTarget } from "./AnimatedHand";
import { HR_TOURS, getTourKeyFromPathname, type PageTour } from "./hr-tour-steps";
import { toast } from "sonner";

interface TutorialContextValue {
  isTourActive: boolean;
  activeTourKey: string | null;
  startTour: (tourKey?: string) => void;
  stopTour: () => void;
  hasTourForCurrentPage: boolean;
  currentTourTitle: string | null;
}

const TutorialContext = createContext<TutorialContextValue | null>(null);

export function TutorialTourProvider({ children }: { children: React.ReactNode }) {
  const [isTourActive, setIsTourActive] = useState(false);
  const [activeTourKey, setActiveTourKey] = useState<string | null>(null);
  const [handTarget, setHandTarget] = useState<HandTarget | null>(null);
  
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const currentPathTourKey = getTourKeyFromPathname(pathname);
  const currentTourConfig = currentPathTourKey ? HR_TOURS[currentPathTourKey] : null;

  const driverRef = useRef<Driver | null>(null);

  const stopTour = useCallback(() => {
    if (driverRef.current) {
      driverRef.current.destroy();
      driverRef.current = null;
    }
    setIsTourActive(false);
    setActiveTourKey(null);
    setHandTarget(null);
  }, []);

  const startTour = useCallback((tourKey?: string) => {
    const key = tourKey || currentPathTourKey || "general-erp";
    const pageTour: PageTour = HR_TOURS[key] || HR_TOURS["general-erp"];
    if (!pageTour) {
      toast.info("No tutorial steps configured for this view yet.");
      return;
    }

    // Filter steps that have matching elements currently in the DOM
    const resolvedSteps: DriveStep[] = [];

    pageTour.steps.forEach((step) => {
      let matchedSel = step.element;
      let isFound = false;

      try {
        const selectors = step.element.split(",").map((s) => s.trim());
        for (const sel of selectors) {
          if (document.querySelector(sel)) {
            matchedSel = sel;
            isFound = true;
            break;
          }
        }
      } catch {
        isFound = false;
      }

      if (isFound) {
        resolvedSteps.push({
          element: matchedSel,
          popover: {
            title: step.title,
            description: step.description,
            side: step.side || "bottom",
            align: step.align || "start",
            showButtons: ["next", "previous", "close"],
            nextBtnText: "Next Step 👉",
            prevBtnText: "👈 Back",
            progressText: `Step ${resolvedSteps.length + 1}`,
          },
        });
      }
    });

    const finalSteps: DriveStep[] = resolvedSteps.length > 0 ? resolvedSteps : [
      {
        element: "header",
        popover: {
          title: pageTour.pageTitle,
          description: "Welcome to this module. Explore features, actions, and interactive tools using the top navigation and sidebar.",
          side: "bottom",
          align: "start",
          showButtons: ["close"],
          nextBtnText: "Got it! 👍",
        },
      }
    ];

    finalSteps.forEach((s, idx) => {
      if (s.popover) {
        s.popover.progressText = `Step ${idx + 1} of ${finalSteps.length}`;
        if (idx === finalSteps.length - 1) {
          s.popover.nextBtnText = "Complete Guide 🎉";
        }
      }
    });

    const driveSteps = finalSteps;

    try {
      const driverInstance = driver({
        animate: true,
        smoothScroll: true,
        allowClose: true,
        stagePadding: 8,
        stageRadius: 10,
        showProgress: true,
        popoverClass: "driver-popover-theme",
        overlayColor: "#020617",
        overlayOpacity: 0.75,
        steps: driveSteps,
        onHighlightStarted: (element?: Element) => {
          if (element) {
            const rect = element.getBoundingClientRect();
            // Find actionText for this element
            const activeStepObj = pageTour.steps.find((s) => {
              try {
                return element.matches(s.element);
              } catch {
                return false;
              }
            });

            setHandTarget({
              x: rect.left,
              y: rect.top,
              width: rect.width,
              height: rect.height,
              actionText: activeStepObj?.actionText || "👆 Tap to interact",
            });
          }
        },
        onHighlighted: (element?: Element) => {
          if (element) {
            const rect = element.getBoundingClientRect();
            const activeStepObj = pageTour.steps.find((s) => {
              try {
                return element.matches(s.element);
              } catch {
                return false;
              }
            });

            setHandTarget({
              x: rect.left,
              y: rect.top,
              width: rect.width,
              height: rect.height,
              actionText: activeStepObj?.actionText || "👆 Tap to interact",
            });
          }
        },
        onDeselected: () => {
          setHandTarget(null);
        },
        onDestroyStarted: () => {
          setHandTarget(null);
          setIsTourActive(false);
          setActiveTourKey(null);
        },
        onDestroyed: () => {
          setHandTarget(null);
          setIsTourActive(false);
          setActiveTourKey(null);
          driverRef.current = null;
        },
      });

      driverRef.current = driverInstance;
      setIsTourActive(true);
      setActiveTourKey(key);
      driverInstance.drive();
    } catch (err) {
      console.error("Failed to start tutorial:", err);
      toast.error("Could not start tutorial tour.");
    }
  }, [currentPathTourKey]);

  // Clean up tour if user navigates away
  useEffect(() => {
    if (isTourActive) {
      stopTour();
    }
  }, [pathname]);

  return (
    <TutorialContext.Provider
      value={{
        isTourActive,
        activeTourKey,
        startTour,
        stopTour,
        hasTourForCurrentPage: Boolean(currentTourConfig),
        currentTourTitle: currentTourConfig?.pageTitle || null,
      }}
    >
      {children}
      {/* Animated Hand overlay */}
      <AnimatedHandPointer target={handTarget} />
    </TutorialContext.Provider>
  );
}

export function useTutorial() {
  const context = useContext(TutorialContext);
  if (!context) {
    throw new Error("useTutorial must be used within a TutorialTourProvider");
  }
  return context;
}
