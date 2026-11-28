import React, { useState, useEffect } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";

/**
 * VeriWrite OCR Text Review & Correction Modal
 *
 * Allows students to inspect and correct text extracted from printed document photos
 * before submitting into the stylometric integrity analysis pipeline.
 */
export default function OcrTextReviewModal({
  visible,
  assignment,
  initialText = "",
  onClose,
  onSaveOnly,
  onConfirmAndAnalyze,
}) {
  const [editedText, setEditedText] = useState(initialText);
  const [isSaving, setIsSaving] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (visible) {
      setEditedText(initialText || "");
      setErrorMessage("");
      setIsSaving(false);
      setIsAnalyzing(false);
    }
  }, [visible, initialText]);

  if (!visible) {
    return null;
  }

  // Live text metrics
  const trimmed = editedText.trim();
  const wordCount = trimmed.length > 0 ? trimmed.split(/\s+/).length : 0;
  const characterCount = editedText.length;
  const paragraphCount =
    trimmed.length > 0
      ? trimmed.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length
      : 0;

  const handleSaveOnlyPress = async () => {
    if (isSaving || isAnalyzing) return;
    if (!trimmed) {
      setErrorMessage("Document text cannot be empty.");
      return;
    }
    setErrorMessage("");
    setIsSaving(true);
    try {
      if (typeof onSaveOnly === "function") {
        await onSaveOnly(editedText);
      }
    } catch (err) {
      setErrorMessage(err?.message || "Failed to save text corrections.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmAndAnalyzePress = async () => {
    if (isSaving || isAnalyzing) return;
    if (!trimmed) {
      setErrorMessage("Document text cannot be empty.");
      return;
    }
    if (wordCount < 10) {
      setErrorMessage("Please ensure at least 10 words of text are present for writing analysis.");
      return;
    }
    setErrorMessage("");
    setIsAnalyzing(true);
    try {
      if (typeof onConfirmAndAnalyze === "function") {
        await onConfirmAndAnalyze(editedText);
      }
    } catch (err) {
      setErrorMessage(err?.message || "Failed to initiate analysis with corrected text.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={() => {
        if (!isSaving && !isAnalyzing && typeof onClose === "function") {
          onClose();
        }
      }}
    >
      <SafeAreaView className="flex-1 bg-[#090D1A]" edges={["top", "bottom", "left", "right"]}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          className="flex-1"
        >
          {/* Header Bar */}
          <View className="flex-row items-center justify-between px-4 py-3 border-b border-[#1A223B]">
            <Pressable
              onPress={onClose}
              disabled={isSaving || isAnalyzing}
              className={`w-9 h-9 rounded-xl bg-[#14192C] border border-[#222943] items-center justify-center ${
                isSaving || isAnalyzing ? "opacity-50" : "active:opacity-80"
              }`}
              accessibilityRole="button"
              accessibilityLabel="Close OCR review"
            >
              <Ionicons name="close" size={18} color="#94A3B8" />
            </Pressable>

            <View className="flex-row items-center bg-[#112236] border border-[#1B3552] rounded-full px-3 py-1">
              <View className="w-1.5 h-1.5 rounded-full bg-[#38BDF8] mr-2" />
              <Text className="text-[10px] font-bold tracking-[1.2px] text-[#38BDF8] uppercase">
                OCR TEXT REVIEW
              </Text>
            </View>

            <View className="w-9" />
          </View>

          <ScrollView
            className="flex-1 px-4 pt-3"
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Title & Description */}
            <Text className="text-[18px] font-bold text-white mb-1">
              Verify Printed Document Text
            </Text>
            <Text className="text-[12.5px] leading-[18px] text-[#8E96B0] mb-3">
              Review and correct any text extracted via OCR from your photo. Ensure academic phrases, wording, and punctuation are accurate before running stylometric analysis.
            </Text>

            {/* Document Info Card */}
            {assignment && (
              <View className="bg-[#12172A] border border-[#1F2742] rounded-xl p-3 mb-3 flex-row items-center">
                <View className="w-9 h-9 rounded-lg bg-[#0C1424] border border-[#18314F] items-center justify-center mr-3">
                  <Ionicons name="document-text-outline" size={17} color="#38BDF8" />
                </View>
                <View className="flex-1">
                  <Text className="text-[13px] font-bold text-white numberOfLines={1}">
                    {assignment.title || "Document Submission"}
                  </Text>
                  <Text className="text-[11px] text-[#8E96B0] mt-0.5">
                    {assignment.originalFileName || "Printed Document Photo"}
                  </Text>
                </View>
              </View>
            )}

            {/* Informational Guidance Banner */}
            <View className="bg-[#0D182B] border border-[#1B3552] rounded-xl p-3 mb-3 flex-row items-start">
              <Ionicons
                name="information-circle-outline"
                size={17}
                color="#38BDF8"
                style={{ marginTop: 1, marginRight: 8 }}
              />
              <Text className="text-[11.5px] leading-[16px] text-[#93C5FD] flex-1">
                You can edit the text directly in the box below. Stylometric analysis indicators (MATTR, sentence cadence, and phrase detection) will be evaluated on your verified text.
              </Text>
            </View>

            {/* Error Banner */}
            {errorMessage ? (
              <View className="bg-[#2B1117] border border-[#EF4444]/40 rounded-xl p-3 mb-3 flex-row items-start">
                <Ionicons
                  name="alert-circle-outline"
                  size={17}
                  color="#F87171"
                  style={{ marginTop: 1, marginRight: 8 }}
                />
                <Text className="text-[11.5px] leading-[16px] text-[#FECACA] flex-1">
                  {errorMessage}
                </Text>
                <Pressable onPress={() => setErrorMessage("")} hitSlop={8}>
                  <Ionicons name="close" size={14} color="#FECACA" />
                </Pressable>
              </View>
            ) : null}

            {/* Live Metrics Header */}
            <View className="flex-row items-center justify-between mb-1.5 px-0.5">
              <Text className="text-[12px] font-semibold text-[#CBD5E1]">
                Extracted Text Content
              </Text>
              <View className="flex-row items-center gap-2">
                <View className="bg-[#141C38] px-2 py-0.5 rounded-md">
                  <Text className="text-[10.5px] font-bold text-[#38BDF8]">
                    {wordCount} words
                  </Text>
                </View>
                <View className="bg-[#141C38] px-2 py-0.5 rounded-md">
                  <Text className="text-[10.5px] font-medium text-[#94A3B8]">
                    {paragraphCount} {paragraphCount === 1 ? "para" : "paras"}
                  </Text>
                </View>
                <View className="bg-[#141C38] px-2 py-0.5 rounded-md">
                  <Text className="text-[10.5px] font-medium text-[#94A3B8]">
                    {characterCount} chars
                  </Text>
                </View>
              </View>
            </View>

            {/* Editable Text Area */}
            <View className="bg-[#0B1021] border border-[#202946] rounded-xl p-3 mb-4 min-h-[220px]">
              <TextInput
                value={editedText}
                onChangeText={(val) => {
                  setEditedText(val);
                  if (errorMessage) setErrorMessage("");
                }}
                multiline
                scrollEnabled={false}
                placeholder="No readable text detected. You may type or paste the printed document text here..."
                placeholderTextColor="#475569"
                style={styles.textInput}
                textAlignVertical="top"
                editable={!isSaving && !isAnalyzing}
              />
            </View>

            {/* Action Buttons */}
            <View className="gap-2.5 pb-6">
              {/* Primary: Confirm & Run Analysis */}
              <Pressable
                onPress={handleConfirmAndAnalyzePress}
                disabled={isSaving || isAnalyzing}
                accessibilityRole="button"
                accessibilityLabel="Confirm text and run stylometric analysis"
              >
                <LinearGradient
                  colors={["#0284C7", "#0EA5E9"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  className="rounded-xl h-[46px] flex-row items-center justify-center shadow-lg"
                  style={isSaving || isAnalyzing ? { opacity: 0.6 } : undefined}
                >
                  {isAnalyzing ? (
                    <ActivityIndicator size="small" color="#FFFFFF" style={{ marginRight: 8 }} />
                  ) : (
                    <Ionicons name="sparkles-outline" size={17} color="#FFFFFF" style={{ marginRight: 7 }} />
                  )}
                  <Text className="text-[13.5px] font-bold text-white">
                    {isAnalyzing ? "Starting Analysis..." : "Confirm & Run Analysis"}
                  </Text>
                </LinearGradient>
              </Pressable>

              {/* Secondary: Save Corrections Only */}
              <Pressable
                onPress={handleSaveOnlyPress}
                disabled={isSaving || isAnalyzing}
                className={`bg-[#14192C] border border-[#232B47] rounded-xl h-[44px] flex-row items-center justify-center ${
                  isSaving || isAnalyzing ? "opacity-50" : "active:opacity-85"
                }`}
                accessibilityRole="button"
                accessibilityLabel="Save corrections and go to papers"
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color="#38BDF8" style={{ marginRight: 8 }} />
                ) : (
                  <Ionicons name="save-outline" size={16} color="#38BDF8" style={{ marginRight: 7 }} />
                )}
                <Text className="text-[13px] font-semibold text-[#E2E8F0]">
                  {isSaving ? "Saving..." : "Save Corrections (Analyze Later)"}
                </Text>
              </Pressable>

              {/* Discard / Close Button */}
              <Pressable
                onPress={onClose}
                disabled={isSaving || isAnalyzing}
                className="py-2 items-center justify-center active:opacity-70"
                accessibilityRole="button"
                accessibilityLabel="Dismiss without saving"
              >
                <Text className="text-[12px] text-[#64748B]">
                  Skip Review & Return to Papers
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  textInput: {
    color: "#E2E8F0",
    fontSize: 13.5,
    lineHeight: 21,
    minHeight: 180,
  },
});