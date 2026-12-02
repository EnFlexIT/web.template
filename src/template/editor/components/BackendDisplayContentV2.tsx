import React, { useMemo, useState } from "react";
import { View, ScrollView } from "react-native";
import { useTranslation } from "react-i18next";
import { useUnistyles } from "react-native-unistyles";
import { VictoryPie, VictoryChart, VictoryBar, VictoryLine, VictoryScatter } from "enflex.it-graph";

import { ThemedText } from "@/template/components/design-system/themed/ThemedText";
import { Table } from "@/template/components/design-system/ui-elements/Table";
import { createEnFlexChart } from "@/template/styles/charttheme";

import {
  mapBackendDisplayContentV2,
} from "../adapters/mapBackendDisplayContentV2";

interface BackendDisplayContentV2Props {
  content: unknown;
}

export function BackendDisplayContentV2({
  content,
}: BackendDisplayContentV2Props) {
  const { t } = useTranslation(["Editor"]);
  const { theme } = useUnistyles();
  const [width, setWidth] = useState(0);

  const model = useMemo(
    () => mapBackendDisplayContentV2(content),
    [content],
  );

  const chartTheme = useMemo(
    () => createEnFlexChart(theme),
    [theme],
  );

  if (model.kind === "pie") {
    const size = Math.min(width, 280);

    return (
      <View
        testID="backend-display-pie"
        style={{
          width: "100%",
          minWidth: 0,
          gap: 8,
          alignItems: "center",
        }}
        onLayout={event =>
          setWidth(event.nativeEvent.layout.width)
        }
      >
        <ThemedText
          style={{ fontSize: 17, fontWeight: "600" }}
        >
          {model.title}
        </ThemedText>

        {model.seriesLabel !== "" && (
          <ThemedText>{model.seriesLabel}</ThemedText>
        )}

        {size > 0 && (
          <View style={{
            width: size,
            height: size,
            overflow: "hidden",
            alignSelf: "center",
          }}>
          <VictoryPie
            theme={chartTheme}
            width={size}
            height={size}
            data={model.data}
            x="category"
            y="value"
            labels={({ datum }: { datum: { category: string } }) =>
              model.showLegend ? "" : datum.category
            }
          />
          </View>
        )}

        {model.showLegend && (
          <View style={{ alignSelf: "stretch", gap: 6 }}>
            {model.data.map((point, index) => (
              <View
                key={point.category}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <View
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 3,
                    backgroundColor:
                      chartTheme.pie.colorScale[
                        index % chartTheme.pie.colorScale.length
                      ],
                  }}
                />

                <ThemedText>
                  {point.category}: {point.value}
                </ThemedText>
              </View>
            ))}
          </View>
        )}
      </View>
    );
  }

  if (model.kind === "cartesian") {
    const chartWidth = Math.min(width, 720);
    const colors = chartTheme.pie.colorScale;

    return (
      <View
        testID={`backend-display-${model.chartType}`}
        style={{
          width: "100%",
          minWidth: 0,
          gap: 8,
          alignItems: "center",
        }}
        onLayout={event =>
          setWidth(event.nativeEvent.layout.width)
        }
      >
        <ThemedText
          style={{ fontSize: 17, fontWeight: "600" }}
        >
          {model.title}
        </ThemedText>

        {chartWidth > 0 && (
          <View style={{
            width: chartWidth,
            height: 260,
            overflow: "hidden",
          }}>
            <VictoryChart
              theme={chartTheme}
              width={chartWidth}
              height={260}
              domainPadding={
                model.chartType === "BarChart"
                  ? { x: 25 }
                  : undefined
              }
              scale={
                model.chartType === "TimeSeriesChart"
                  ? { x: "time", y: "linear" }
                  : undefined
              }
            >
              {model.series.map((series, index) => {
                const color = colors[index % colors.length];

                if (model.chartType === "ScatterPlot") {
                  return (
                    <VictoryScatter
                      key={index}
                      data={series.data}
                      x="x"
                      y="y"
                      size={4}
                      style={{
                        data: {
                          fill: color,
                          opacity: 0.85,
                        },
                      }}
                    />
                  );
                }

                return model.chartType === "BarChart" ? (
                  <VictoryBar
                    key={index}
                    data={series.data}
                    x="x"
                    y="y"
                    style={{ data: { fill: color } }}
                  />
                ) : (
                  <VictoryLine
                    key={index}
                    data={series.data}
                    x="x"
                    y="y"
                    style={{
                      data: { stroke: color, strokeWidth: 2 },
                    }}
                  />
                );
              })}
            </VictoryChart>
          </View>
        )}

        {model.showLegend && (
          <View style={{ alignSelf: "stretch", gap: 6 }}>
            {model.series.map((series, index) => (
              <View
                key={index}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <View style={{
                  width: 12,
                  height: 12,
                  borderRadius: 3,
                  backgroundColor: colors[index % colors.length],
                }} />
                <ThemedText>{series.label}</ThemedText>
              </View>
            ))}
          </View>
        )}
      </View>
    );
  }

  if (model.kind === "table") {
    const rows = [
      model.headers.map((header, index) => (
        <ThemedText
          key={index}
          style={{ fontWeight: "600" }}
        >
          {header}
        </ThemedText>
      )),
      ...model.rows.map(row =>
        row.map((cell, index) => (
          <ThemedText key={index}>{cell}</ThemedText>
        )),
      ),
    ];

    return (
      <View
        testID="backend-display-table"
        style={{ width: "100%", minWidth: 0 }}
      >
        <ScrollView horizontal>
          <View
            style={{
              minWidth: Math.max(
                model.headers.length * 140,
                280,
              ),
            }}
          >
            <Table data={rows} />
          </View>
        </ScrollView>

        {model.rows.length === 0 && (
          <ThemedText>
            {t("backendContent.displayEmptyTable")}
          </ThemedText>
        )}
      </View>
    );
  }

  if (model.kind === "reference") {
    return (
      <ThemedText>
        {t("backendContent.displayReference")}
      </ThemedText>
    );
  }

  if (model.kind === "invalid") {
    return (
      <ThemedText>
        {t("backendContent.displayInvalid")}
      </ThemedText>
    );
  }

  return (
    <ThemedText>
      {t("backendContent.unsupportedType")}
    </ThemedText>
  );
}