"use client";

import { motion, type Variants } from "motion/react";
import { cn } from "@/lib/utils";

const item: Variants = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] } },
};

const group: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.12 } },
};

type Tag = "div" | "section" | "ul" | "li" | "ol" | "article";

interface RevealProps {
  children: React.ReactNode;
  className?: string;
  as?: Tag;
  delay?: number;
}

/** Fades and lifts its content in when it scrolls into view (once). Transform/opacity only — no layout shift. */
export function Reveal({ children, className, as = "div", delay = 0 }: RevealProps) {
  const M = motion[as];
  return (
    <M
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "0px 0px -12% 0px" }}
      variants={item}
      transition={{ delay }}
    >
      {children}
    </M>
  );
}

/** Container whose <RevealItem> children appear one after another. */
export function RevealGroup({ children, className, as = "div" }: Omit<RevealProps, "delay">) {
  const M = motion[as];
  return (
    <M
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "0px 0px -12% 0px" }}
      variants={group}
    >
      {children}
    </M>
  );
}

export function RevealItem({ children, className, as = "div" }: Omit<RevealProps, "delay">) {
  const M = motion[as];
  return (
    <M className={cn(className)} variants={item}>
      {children}
    </M>
  );
}
