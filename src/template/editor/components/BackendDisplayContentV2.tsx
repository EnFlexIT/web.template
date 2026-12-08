import React, { useMemo, useState } from "react";
import { SiteContentPropertiesView } from "@/template/components/dynamic-content/content/SiteContentProperties";
import { SiteContentImageView } from "@/template/components/dynamic-content/content/SiteContentImage";
import { View, ScrollView } from "react-native";
import { useTranslation } from "react-i18next";
import { useUnistyles } from "react-native-unistyles";
import { VictoryPie, VictoryChart, VictoryBar, VictoryLine, VictoryScatter } from "enflex.it-graph";

import { ThemedText } from "@/template/components/design-system/themed/ThemedText";

import { createEnFlexChart } from "@/template/styles/charttheme";

import {
  mapBackendDisplayContentV2,
  formatBackendTableCellV2,
} from "../adapters/mapBackendDisplayContentV2";

interface BackendDisplayContentV2Props {
  content: unknown;
}

export function BackendDisplayContentV2({
  content,
}: BackendDisplayContentV2Props) {
  const { t, i18n } = useTranslation(["Editor"]);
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

  if (model.kind === "properties") {
    return <SiteContentPropertiesView model={model} />;
  }

  if (model.kind === "image") {
    return <SiteContentImageView model={model} />;
  }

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

    // Rebuild the time-scale chart when its data changes.
    const timeSeriesRenderKey =
      model.chartType === "TimeSeriesChart"
        ? JSON.stringify(model.series)
        : undefined;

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
              key={timeSeriesRenderKey}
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
    const colors = theme.colors;
    const border = colors.border ?? "#80808055";
    const language = i18n.resolvedLanguage ?? i18n.language;
    const minimumWidth = model.headers.length * 120;
    const tableWidth = Math.max(width, minimumWidth);

    const isNumeric = (index: number) =>
      ["DOUBLE", "FLOAT", "INTEGER", "LONG"].includes(
        model.dataTypes[index],
      );

    return (
      <View
        testID="backend-display-table"
        style={{
          width: "100%",
          minWidth: 0,
          borderWidth: 1,
          borderColor: border,
          borderRadius: 10,
          overflow: "hidden",
        }}
        onLayout={event =>
          setWidth(event.nativeEvent.layout.width)
        }
      >
        <ScrollView
          horizontal
          style={{ width: "100%" }}
          showsHorizontalScrollIndicator={
            minimumWidth > width
          }
        >
          <View style={{ width: tableWidth }}>
            <View
              style={{
                flexDirection: "row",
                backgroundColor: "#80808018",
                borderBottomWidth: 1,
                borderBottomColor: border,
              }}
            >
              {model.headers.map((header, index) => (
                <View
                  key={index}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    paddingHorizontal: 12,
                    paddingVertical: 14,
                    justifyContent: "center",
                  }}
                >
                  <ThemedText
                    style={{
                      fontWeight: "600",
                      textAlign: isNumeric(index)
                        ? "right"
                        : "left",
                    }}
                  >
                    {header}
                  </ThemedText>
                </View>
              ))}
            </View>

            {model.rows.map((row, rowIndex) => (
              <View
                key={rowIndex}
                style={{
                  flexDirection: "row",
                  backgroundColor:
                    rowIndex % 2 === 1
                      ? "#8080800A"
                      : "transparent",
                  borderBottomWidth:
                    rowIndex === model.rows.length - 1
                      ? 0
                      : 1,
                  borderBottomColor: border,
                }}
              >
                {row.map((cell, index) => {
                  const value = formatBackendTableCellV2(
                    cell,
                    model.dataTypes[index],
                    language,
                  );

                  return (
                    <View
                      key={index}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        paddingHorizontal: 12,
                        paddingVertical: 12,
                        justifyContent: "center",
                      }}
                    >
                      <ThemedText
                        style={{
                          textAlign: isNumeric(index)
                            ? "right"
                            : "left",
                        }}
                      >
                        {value}
                      </ThemedText>
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
        </ScrollView>

        {model.rows.length === 0 && (
          <View style={{ padding: 16 }}>
            <ThemedText>
              {t("backendContent.displayEmptyTable")}
            </ThemedText>
          </View>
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