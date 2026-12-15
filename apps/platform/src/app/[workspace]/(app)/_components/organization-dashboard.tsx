"use client";

import { Settings2 } from "lucide-react";

import { Button } from "@amaxa/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@amaxa/ui/card";
import { Progress } from "@amaxa/ui/progress";

/**
 * Placeholder figures. The real dashboard is built later and will read live
 * data; nothing here is connected to it.
 */
const SAMPLE_STATS = [
  { label: "Active programs", value: "3" },
  { label: "Teams", value: "14" },
  { label: "Sessions completed", value: "62%" },
];

const SAMPLE_PROGRAMS = [
  { name: "Program A", progress: 72 },
  { name: "Program B", progress: 45 },
  { name: "Program C", progress: 18 },
];

export function OrganizationDashboard({
  organizationName,
  subtitle = "Progress across your programs",
}: {
  organizationName: string;
  subtitle?: string;
}) {
  return (
    <main className="flex-1 p-6">
      <div className="mx-auto max-w-6xl space-y-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">
              {organizationName}
            </h1>
            <p className="text-muted-foreground">{subtitle}</p>
          </div>
          <Button
            variant="outline"
            size="icon"
            aria-label="Configure dashboard"
            title="Configure dashboard"
          >
            <Settings2 />
          </Button>
        </div>

        <p className="text-muted-foreground bg-muted/40 rounded-md border border-dashed px-3 py-2 text-sm">
          Sample data. The dashboard will show live figures once it is built.
        </p>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {SAMPLE_STATS.map((stat) => (
            <Card key={stat.label}>
              <CardHeader>
                <CardTitle className="text-muted-foreground text-sm font-medium">
                  {stat.label}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-semibold">{stat.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Program progress</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {SAMPLE_PROGRAMS.map((program) => (
              <div key={program.name} className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>{program.name}</span>
                  <span className="text-muted-foreground">
                    {program.progress}%
                  </span>
                </div>
                <Progress value={program.progress} />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
