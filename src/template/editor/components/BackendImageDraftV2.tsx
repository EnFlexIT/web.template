import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { Platform, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useUnistyles } from "react-native-unistyles";

import { ThemedText } from "@/template/components/design-system/themed/ThemedText";
import { ActionButton } from "@/template/components/design-system/ui-elements/ActionButton";

import { BackendDisplayContentV2 } from "./BackendDisplayContentV2";
import { useBackendLiveContent } from "../context/BackendContentLivePreviewContext";

import {
  buildImageDraftV2,
  detectImageDraftMimeType,
  IMAGE_DRAFT_MIME_TYPES,
  MAX_IMAGE_DRAFT_BYTES,
  type ImageDraft,
} from "../adapters/buildImageDraftV2";

interface Props {
  initialDraft?: ImageDraft;
  saveAvailable?: boolean;
  onExistingPreviewChange?: (
    content: ReturnType<typeof buildImageDraftV2>,
  ) => void;
  menuId: number;
  disabled?: boolean;
  onSaveDraftChange?: (
    draft: ImageDraft | null,
  ) => void;
}

type ImageError =
  "multipleFiles" |
  "tooLarge" |
  "invalidFile" |
  "readFailed" |
  "unsupportedPlatform";

function readImageFile(
  file: File,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Invalid file result"));
        return;
      }

      const separator = reader.result.indexOf(",");

      if (
        separator < 0 ||
        !reader.result
          .slice(0, separator)
          .endsWith(";base64")
      ) {
        reject(new Error("Invalid data URL"));
        return;
      }

      resolve(reader.result.slice(separator + 1));
    };

    reader.onerror = () =>
      reject(new Error("File read failed"));

    reader.onabort = () =>
      reject(new Error("File read aborted"));

    reader.readAsDataURL(file);
  });
}

export function BackendImageDraftV2({
  menuId,
  disabled = false,
  initialDraft,
  saveAvailable = false,
  onExistingPreviewChange,
  onSaveDraftChange,
}: Props) {
  const { t, i18n } = useTranslation(["Editor"]);
  const { theme } = useUnistyles();

  const fileInput = useRef<HTMLInputElement | null>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);

  const { setLiveStructuredDraft } =
    useBackendLiveContent();

  const [draft, setDraft] =
    useState<ImageDraft | null>(initialDraft ?? null);

  const [error, setError] =
    useState<ImageError | null>(null);

  const [busy, setBusy] = useState(false);

  const generation = useRef(0);
  const busyRef = useRef(false);

  const resetDisabled = !initialDraft && disabled;

  useLayoutEffect(() => {
    generation.current += 1;
    busyRef.current = false;
    setBusy(false);
    setDragging(false);
    dragDepth.current = 0;
    setDraft(initialDraft ?? null);
    setError(null);

    return () => {
      generation.current += 1;
      busyRef.current = false;
    };
  }, [
    menuId,
    resetDisabled,
    initialDraft,
    setLiveStructuredDraft,
  ]);

  const content = useMemo(
    () => draft ? buildImageDraftV2(draft) : null,
    [draft],
  );

  // Forward validated local drafts to the owning editor.
  // This callback never performs persistence.
  useEffect(() => {
    onSaveDraftChange?.(
      disabled || busy || !content ? null : draft,
    );
  }, [
    disabled,
    busy,
    content,
    draft,
    onSaveDraftChange,
  ]);

  useEffect(() => {
    return () => {
      onSaveDraftChange?.(null);
    };
  }, [menuId, onSaveDraftChange]);

  useEffect(() => {
    if (onExistingPreviewChange) {
      if (!disabled) onExistingPreviewChange(content);
      return;
    }

    setLiveStructuredDraft?.(
      menuId,
      disabled || !content
        ? null
        : { kind: "image", content },
    );
  }, [
    menuId,
    content,
    disabled,
    onExistingPreviewChange,
    setLiveStructuredDraft,
  ]);

  useEffect(() => {
    return () => {
      if (!onExistingPreviewChange) {
        setLiveStructuredDraft?.(menuId, null);
      }
    };
  }, [menuId, setLiveStructuredDraft, onExistingPreviewChange]);

  const tr = (key: string) =>
    t(`backendContent.imageDraft.${key}`);

  const acceptFiles = async (files: File[]) => {
    if (disabled || busyRef.current) return;

    setError(null);

    if (files.length === 0) return;

    if (files.length !== 1) {
      setError("multipleFiles");
      return;
    }

    const file = files[0];

    if (file.size > MAX_IMAGE_DRAFT_BYTES) {
      setError("tooLarge");
      return;
    }

    if (file.size <= 0) {
      setError("invalidFile");
      return;
    }

    busyRef.current = true;
    setBusy(true);

    const request = ++generation.current;

    const current = () =>
      generation.current === request;

    try {
      const declaredType =
        (file.type || "").toLowerCase();

      const dataInB64 = await readImageFile(file);

      if (!current()) return;

      const mimeType =
        detectImageDraftMimeType(dataInB64);

      if (
        !mimeType ||
        (
          declaredType &&
          declaredType !== "application/octet-stream" &&
          declaredType !== mimeType
        )
      ) {
        setError("invalidFile");
        return;
      }

      const next: ImageDraft = {
        name: file.name,
        size: file.size,
        mimeType,
        dataInB64,
      };

      if (!buildImageDraftV2(next)) {
        setError("invalidFile");
        return;
      }

      setDraft(next);

    } catch {
      if (current()) {
        setError("readFailed");
      }
    } finally {
      if (current()) {
        busyRef.current = false;
        setBusy(false);
      }
    }
  };

  const chooseImage = () => {
    if (disabled || busyRef.current) return;

    if (Platform.OS !== "web") {
      setError("unsupportedPlatform");
      return;
    }

    fileInput.current?.click();
  };

  const onDragEnter = (
    event: React.DragEvent<HTMLDivElement>,
  ) => {
    event.preventDefault();
    event.stopPropagation();

    if (disabled || busyRef.current) return;

    dragDepth.current += 1;
    setDragging(true);
  };

  const onDragOver = (
    event: React.DragEvent<HTMLDivElement>,
  ) => {
    event.preventDefault();
    event.stopPropagation();

    event.dataTransfer.dropEffect =
      disabled || busyRef.current
        ? "none"
        : "copy";
  };

  const onDragLeave = (
    event: React.DragEvent<HTMLDivElement>,
  ) => {
    event.preventDefault();
    event.stopPropagation();

    dragDepth.current = Math.max(
      0,
      dragDepth.current - 1,
    );

    if (dragDepth.current === 0) {
      setDragging(false);
    }
  };

  const onDrop = (
    event: React.DragEvent<HTMLDivElement>,
  ) => {
    event.preventDefault();
    event.stopPropagation();

    dragDepth.current = 0;
    setDragging(false);

    if (disabled || busyRef.current) return;

    void acceptFiles(
      Array.from(event.dataTransfer.files),
    );
  };

  const removeImage = () => {
    if (disabled) return;

    generation.current += 1;
    busyRef.current = false;

    setBusy(false);
    setDraft(null);
    setError(null);
  };

  const language =
    i18n.language?.startsWith("de")
      ? "de-DE"
      : "en-GB";

  return (
    <View
      testID="backend-image-draft"
      style={{ gap: 12, width: "100%", minWidth: 0 }}
    >
      <ThemedText style={{
        fontSize: 17,
        fontWeight: "600",
      }}>
        {tr("title")}
      </ThemedText>

      <ThemedText>{tr("localHint")}</ThemedText>

      <ThemedText>{tr("formats")}</ThemedText>

      {Platform.OS === "web" && React.createElement(
        "div",
        {
          "data-testid": "image-draft-dropzone",
          role: "group",
          "aria-label": tr("dropZone"),
          "aria-disabled": disabled || busy,
          onDragEnter,
          onDragOver,
          onDragLeave,
          onDrop,
          style: {
            width: "100%",
            boxSizing: "border-box",
            border: `2px dashed ${
              dragging
                ? theme.colors.highlight
                : theme.colors.border
            }`,
            backgroundColor: theme.colors.card,
            borderRadius: 8,
            padding: 20,
            opacity: disabled || busy ? 0.6 : 1,
          },
        },
        React.createElement("input", {
          ref: fileInput,
          type: "file",
          accept: IMAGE_DRAFT_MIME_TYPES.join(","),
          multiple: false,
          disabled: disabled || busy,
          style: { display: "none" },
          onChange: (
            event: React.ChangeEvent<HTMLInputElement>,
          ) => {
            const files = Array.from(
              event.currentTarget.files ?? [],
            );

            event.currentTarget.value = "";

            void acceptFiles(files);
          },
        }),
        <View style={{
          gap: 12,
          alignItems: "stretch",
        }}>
          <ThemedText style={{
            textAlign: "center",
            fontWeight: "600",
          }}>
            {dragging
              ? tr("dropNow")
              : tr("dropZone")}
          </ThemedText>

          <ThemedText style={{
            textAlign: "center",
          }}>
            {tr("dropOrChoose")}
          </ThemedText>

          <ActionButton
            label={
              draft ? tr("replace") : tr("choose")
            }
            icon="upload"
            disabled={disabled || busy}
            onPress={chooseImage}
          />
        </View>,
      )}

      {Platform.OS !== "web" && (
        <ActionButton
          label={tr("choose")}
          icon="upload"
          disabled
          onPress={chooseImage}
        />
      )}

      {Platform.OS !== "web" && (
        <ThemedText>
          {tr("unsupportedPlatform")}
        </ThemedText>
      )}

      {busy && (
        <ThemedText>{tr("reading")}</ThemedText>
      )}

      {error && (
        <ThemedText accessibilityRole="alert">
          {tr(error)}
        </ThemedText>
      )}

      {draft && (
        <View style={{ gap: 6 }}>
          <ThemedText>
            {t("backendContent.imageDraft.fileName", {
              name: draft.name,
            })}
          </ThemedText>

          <ThemedText>
            {t("backendContent.imageDraft.fileType", {
              type: draft.mimeType,
            })}
          </ThemedText>

          <ThemedText>
            {t("backendContent.imageDraft.fileSize", {
              size: new Intl.NumberFormat(language, {
                maximumFractionDigits: 1,
              }).format(draft.size / 1024),
            })}
          </ThemedText>

          <ActionButton
            label={tr("remove")}
            variant="secondary"
            disabled={disabled}
            onPress={removeImage}
          />
        </View>
      )}

      {content && (
        setLiveStructuredDraft ? (
          <ThemedText>
            {tr("previewWorkspace")}
          </ThemedText>
        ) : (
          <BackendDisplayContentV2
            content={content}
          />
        )
      )}

      {!saveAvailable && <ThemedText>{tr("saveUnavailable")}</ThemedText>}
    </View>
  );
}