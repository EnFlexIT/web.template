import React, { Dispatch, useState } from "react";
import { Image, Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";

import type {
  SiteContentImage as SiteContentImageType,
} from "@/api/implementation/Dynamic-Content-Api";

import { ThemedText } from "@/template/components/design-system/themed/ThemedText";

import {
  mapBackendImageV2,
  type BackendImageModelV2,
} from "@/template/editor/adapters/mapBackendDisplayContentV2";

interface SiteContentImageViewProps {
  model: BackendImageModelV2;
}

export function SiteContentImageView({
  model,
}: SiteContentImageViewProps) {
  const { t } = useTranslation(["Editor"]);
  const [width, setWidth] = useState(0);

  const uri =
    `data:${model.mimeType};base64,${model.dataInB64}`;

  const [dimensions, setDimensions] = useState<{
    uri: string;
    width: number;
    height: number;
  } | null>(null);

  const [failedUri, setFailedUri] =
    useState<string | null>(null);

  const currentDimensions =
    dimensions?.uri === uri ? dimensions : null;

  const imageWidth = currentDimensions
    ? Math.min(width, currentDimensions.width)
    : width;

  const imageHeight = currentDimensions
    ? Math.min(
        600,
        imageWidth *
          currentDimensions.height /
          currentDimensions.width,
      )
    : 200;

  return (
    <View
      testID="backend-display-image"
      style={{
        width: "100%",
        minWidth: 0,
        alignItems: "center",
      }}
      onLayout={event =>
        setWidth(event.nativeEvent.layout.width)
      }
    >
      {failedUri === uri ? (
        <ThemedText>
          {t("backendContent.displayInvalid")}
        </ThemedText>
      ) : width > 0 ? (
        <Image
          source={{ uri }}
          resizeMode="contain"
          style={{
            width: imageWidth,
            height: Math.max(1, imageHeight),
          }}
          onLoad={event => {
            const source = event.nativeEvent.source;

            if (
              source &&
              Number.isFinite(source.width) &&
              Number.isFinite(source.height) &&
              source.width > 0 &&
              source.height > 0
            ) {
              setDimensions({
                uri,
                width: source.width,
                height: source.height,
              });
            }
          }}
          onError={() => setFailedUri(uri)}
        />
      ) : null}
    </View>
  );
}

interface SiteContentImageProps {
  content: SiteContentImageType;
  canEdit: boolean;
  setChangerVisible: Dispatch<
    React.SetStateAction<boolean>
  >;
}

export function SiteContentImage({
  content,
  canEdit,
  setChangerVisible,
}: SiteContentImageProps) {
  const { t } = useTranslation(["Editor"]);
  const model = mapBackendImageV2(content);

  if (model.kind === "invalid") {
    return (
      <ThemedText>
        {t("backendContent.displayInvalid")}
      </ThemedText>
    );
  }

  if (content.editable && canEdit) {
    return (
      <Pressable
        style={{ width: "100%" }}
        onPress={() => setChangerVisible(true)}
      >
        <SiteContentImageView model={model} />
      </Pressable>
    );
  }

  return <SiteContentImageView model={model} />;
}
