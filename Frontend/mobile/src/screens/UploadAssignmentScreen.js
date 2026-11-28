import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  Image,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { validatePickedDocument } from "../utils/fileValidation";
import { ASSIGNMENT_ENDPOINTS } from "../config/api";
import {
  authenticatedRequest,
  fetchTeacherSubjects,
  updateAssignmentText,
  triggerWritingAnalysis,
} from "../utils/apiClient";
import OcrTextReviewModal from "../components/OcrTextReviewModal";

const ALLOWED_FORMAT_BADGES = ["PDF", "DOCX", "TXT", "JPG", "JPEG", "PNG"];
const MAX_TITLE_LENGTH = 150;
const MAX_COURSE_LENGTH = 100;
const MAX_NOTES_LENGTH = 500;

/**
 * Normalizes assets returned by expo-image-picker for seamless compatibility
 * with existing validatePickedDocument utility and file upload pipeline.
 */
const adaptImagePickerAsset = async (asset) => {
  let uri = asset?.uri || "";
  let size = typeof asset?.fileSize === "number" ? asset.fileSize : asset?.size;
  let mimeType = asset?.mimeType || "";

  if (!mimeType) {
    if (uri.toLowerCase().endsWith(".png")) {
      mimeType = "image/png";
    } else {
      mimeType = "image/jpeg";
    }
  }

  let name = (asset?.fileName || asset?.name || "").trim();
  if (!name) {
    const ext = mimeType === "image/png" ? ".png" : ".jpg";
    name = `printed_scan_${Date.now()}${ext}`;
  }

  if (typeof size !== "number" || size <= 0) {
    try {
      const fileInfo = await FileSystem.getInfoAsync(uri);
      if (fileInfo && typeof fileInfo.size === "number" && fileInfo.size > 0) {
        size = fileInfo.size;
      }
    } catch (_err) {
      size = 1024 * 1024;
    }
  }

  return {
    uri,
    name,
    mimeType,
    size: size || 1024 * 1024,
  };
};

export default function UploadAssignmentScreen({
  onBack,
  onUploadSuccess,
  onUnauthorized,
  onUploadingChange,
  onStartAnalysis,
}) {
  const [assignmentTitle, setAssignmentTitle] = useState(
    "Neural Networks & Ethics in Modern Machine Learning"
  );
  const [courseSubject, setCourseSubject] = useState(
    "CS 4820: Ethical Artificial Intelligence"
  );
  const [notes] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [fileError, setFileError] = useState("");
  const [isPickingFile, setIsPickingFile] = useState(false);

  // Dynamic registered teacher selection states
  const [teachers, setTeachers] = useState([]);
  const [selectedTeacherId, setSelectedTeacherId] = useState("");
  const [isLoadingTeachers, setIsLoadingTeachers] = useState(true);
  const [teachersError, setTeachersError] = useState("");
  const [isTeacherDropdownOpen, setIsTeacherDropdownOpen] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submitSuccess, setSubmitSuccess] = useState("");

  // Printed Image OCR Text Review states
  const [showOcrReviewModal, setShowOcrReviewModal] = useState(false);
  const [ocrUploadedAssignment, setOcrUploadedAssignment] = useState(null);
  const [ocrExtractedText, setOcrExtractedText] = useState("");

  // Fetch registered teachers from student's academic institution
  useEffect(() => {
    let isMounted = true;

    const fetchTeachers = async () => {
      setIsLoadingTeachers(true);
      setTeachersError("");
      try {
        const response = await authenticatedRequest(
          ASSIGNMENT_ENDPOINTS.TEACHERS,
          {
            method: "GET",
            onUnauthorized,
          }
        );

        if (!isMounted) return;

        if (response.ok && response.data?.success) {
          const list = Array.isArray(response.data.teachers)
            ? response.data.teachers
            : [];
          setTeachers(list);
          if (list.length === 1) {
            setSelectedTeacherId(list[0].id);
          }
        } else {
          setTeachersError(
            response.data?.message ||
              "Unable to load teachers for your institution."
          );
        }
      } catch (_err) {
        if (isMounted) {
          setTeachersError("Failed to connect to faculty directory.");
        }
      } finally {
        if (isMounted) {
          setIsLoadingTeachers(false);
        }
      }
    };

    fetchTeachers();

    return () => {
      isMounted = false;
    };
  }, [onUnauthorized]);

  const [teacherSubjects, setTeacherSubjects] = useState([]);

  useEffect(() => {
    if (!selectedTeacherId) {
      setTeacherSubjects([]);
      return;
    }

    let isMounted = true;
    fetchTeacherSubjects(selectedTeacherId)
      .then((res) => {
        if (isMounted && res.ok && Array.isArray(res.data?.subjects)) {
          setTeacherSubjects(res.data.subjects);
        }
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [selectedTeacherId]);

  useEffect(() => {
    if (typeof onUploadingChange === "function") {
      onUploadingChange(isSubmitting);
    }
    return () => {
      if (typeof onUploadingChange === "function") {
        onUploadingChange(false);
      }
    };
  }, [isSubmitting, onUploadingChange]);

  const handleBackPress = () => {
    if (isSubmitting) {
      return;
    }
    if (typeof onBack === "function") {
      onBack();
    }
  };

  const handlePickDocument = async () => {
    if (isPickingFile || isSubmitting) {
      return;
    }

    setIsPickingFile(true);
    setFileError("");
    setSubmitError("");
    setSubmitSuccess("");

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        multiple: false,
        copyToCacheDirectory: true,
      });

      // 1. Handle user canceling the picker cleanly without error
      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      // 2. Enforce single file selection (take only the first asset)
      const pickedAsset = result.assets[0];

      // 3. Validate file format (PDF, DOCX, TXT, JPG, JPEG, PNG) and max size (10 MB)
      const validation = validatePickedDocument(pickedAsset);

      if (!validation.valid) {
        setFileError(validation.error);
        return;
      }

      // 4. Save valid file metadata (replaces any previously selected file)
      setSelectedFile(validation.file);
      setFileError("");
      setSubmitError("");
    } catch (_error) {
      setFileError(
        "Unable to open the document picker. Please check storage permissions and try again."
      );
    } finally {
      setIsPickingFile(false);
    }
  };

  const handleTakePhoto = async () => {
    if (isPickingFile || isSubmitting) {
      return;
    }

    setIsPickingFile(true);
    setFileError("");
    setSubmitError("");
    setSubmitSuccess("");

    try {
      const permissionResult =
        await ImagePicker.requestCameraPermissionsAsync();
      if (!permissionResult.granted) {
        setFileError(
          "Camera permission is required to capture photos of printed documents. Please grant camera access in settings."
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 1,
        allowsEditing: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      const adapted = await adaptImagePickerAsset(asset);
      const validation = validatePickedDocument(adapted);

      if (!validation.valid) {
        setFileError(validation.error);
        return;
      }

      setSelectedFile(validation.file);
      setFileError("");
      setSubmitError("");
    } catch (_error) {
      setFileError(
        "Unable to access camera. Please check device camera permissions and try again."
      );
    } finally {
      setIsPickingFile(false);
    }
  };

  const handlePickFromGallery = async () => {
    if (isPickingFile || isSubmitting) {
      return;
    }

    setIsPickingFile(true);
    setFileError("");
    setSubmitError("");
    setSubmitSuccess("");

    try {
      const permissionResult =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        setFileError(
          "Photo library permission is required to select images. Please grant gallery access in settings."
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 1,
        allowsMultipleSelection: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      const adapted = await adaptImagePickerAsset(asset);
      const validation = validatePickedDocument(adapted);

      if (!validation.valid) {
        setFileError(validation.error);
        return;
      }

      setSelectedFile(validation.file);
      setFileError("");
      setSubmitError("");
    } catch (_error) {
      setFileError(
        "Unable to access photo gallery. Please check storage permissions and try again."
      );
    } finally {
      setIsPickingFile(false);
    }
  };

  const handleOcrSaveOnly = async (correctedText) => {
    if (!ocrUploadedAssignment?.id) return;
    const response = await updateAssignmentText(
      ocrUploadedAssignment.id,
      correctedText,
      { onUnauthorized }
    );
    if (response.ok && response.data?.success) {
      setShowOcrReviewModal(false);
      if (typeof onUploadSuccess === "function") {
        await onUploadSuccess(response.data?.assignment || ocrUploadedAssignment);
      }
    } else {
      throw new Error(
        response.data?.message || "Failed to save text corrections."
      );
    }
  };

  const handleOcrConfirmAndAnalyze = async (correctedText) => {
    if (!ocrUploadedAssignment?.id) return;
    setShowOcrReviewModal(false);
    if (typeof onStartAnalysis === "function") {
      onStartAnalysis({
        ...ocrUploadedAssignment,
        extractedText: correctedText,
      });
    } else {
      const response = await triggerWritingAnalysis(ocrUploadedAssignment.id, {
        forceReanalysis: true,
        correctedText,
        onUnauthorized,
      });
      if (response.ok && response.data?.success) {
        if (typeof onUploadSuccess === "function") {
          await onUploadSuccess(response.data?.assignment || ocrUploadedAssignment);
        }
      } else {
        throw new Error(
          response.data?.message || "Failed to analyze corrected text."
        );
      }
    }
  };

  const handleRemoveFile = () => {
    if (isSubmitting || isPickingFile) {
      return;
    }
    setSelectedFile(null);
    setFileError("");
    setSubmitError("");
    setSubmitSuccess("");
  };

  const handleSubmitAssignment = async () => {
    if (isSubmitting || isPickingFile) {
      return;
    }

    setSubmitError("");
    setSubmitSuccess("");

    const trimmedTitle = assignmentTitle.trim();
    const trimmedCourse = courseSubject.trim();
    const trimmedNotes = notes.trim();

    if (!trimmedTitle) {
      setSubmitError("Assignment title is required.");
      return;
    }

    if (trimmedTitle.length > MAX_TITLE_LENGTH) {
      setSubmitError(
        `Assignment title cannot exceed ${MAX_TITLE_LENGTH} characters.`
      );
      return;
    }

    if (!trimmedCourse) {
      setSubmitError("Course / Subject is required.");
      return;
    }

    if (trimmedCourse.length > MAX_COURSE_LENGTH) {
      setSubmitError(
        `Course / Subject cannot exceed ${MAX_COURSE_LENGTH} characters.`
      );
      return;
    }

    if (trimmedNotes.length > MAX_NOTES_LENGTH) {
      setSubmitError(`Notes cannot exceed ${MAX_NOTES_LENGTH} characters.`);
      return;
    }

    if (!selectedFile || !selectedFile.uri) {
      setSubmitError(
        "Please select a valid assignment file (PDF, DOCX, TXT, JPG, JPEG, or PNG) before submitting."
      );
      return;
    }

    if (!selectedTeacherId) {
      setSubmitError(
        "Teacher selection is required. Please select a registered teacher from your institution."
      );
      return;
    }

    setIsSubmitting(true);

    try {
      // Build multipart/form-data payload without manually setting Content-Type
      const formData = new FormData();
      formData.append("title", trimmedTitle);
      formData.append("course", trimmedCourse);
      formData.append("teacherId", selectedTeacherId);
      formData.append("teacher", selectedTeacherId);
      if (trimmedNotes) {
        formData.append("notes", trimmedNotes);
      }
      formData.append("file", {
        uri: selectedFile.uri,
        name: selectedFile.name,
        type: selectedFile.mimeType || "application/octet-stream",
      });

      const response = await authenticatedRequest(ASSIGNMENT_ENDPOINTS.UPLOAD, {
        method: "POST",
        body: formData,
        onUnauthorized,
      });

      if (response.status === 201 && response.ok) {
        const assignmentData = response.data?.assignment || {};
        const isImage = isImageFile || assignmentData.fileCategory === "IMAGE";
        const returnedExtractedText =
          response.data?.extractedText ||
          assignmentData.extractedText ||
          "";

        if (isImage) {
          // Open OCR Text Review & Correction modal for image submissions
          setOcrUploadedAssignment(assignmentData);
          setOcrExtractedText(returnedExtractedText);
          setShowOcrReviewModal(true);
          setSubmitSuccess(
            "Printed document uploaded and text extracted via OCR! Please review and verify below."
          );
          return;
        }

        setSubmitSuccess(
          response.data?.message ||
            "Assignment uploaded and verified successfully! Redirecting to your Papers..."
        );

        await new Promise((resolve) => setTimeout(resolve, 650));

        if (typeof onUploadSuccess === "function") {
          await onUploadSuccess(response.data?.assignment);
        }
        return;
      }

      if (response.status === 401 || response.isUnauthorized) {
        setSubmitError(
          response.data?.message ||
            "Your session has expired. Please sign in again."
        );
        return;
      }

      if (response.status === 403 || response.isForbidden) {
        setSubmitError(
          response.data?.message ||
            "Access denied. Only students are authorized to submit assignments."
        );
        return;
      }

      if (response.status === 413) {
        setSubmitError(
          response.data?.message ||
            "File size exceeds the 10 MB maximum limit per submission."
        );
        return;
      }

      if (response.status === 400) {
        setSubmitError(
          response.data?.message ||
            "Invalid submission details or unsupported file format. Please check your file and try again."
        );
        return;
      }

      if (response.status >= 500) {
        setSubmitError(
          response.data?.message ||
            "Server error while saving your assignment. Please try again shortly."
        );
        return;
      }

      setSubmitError(
        response.data?.message ||
          "Unable to upload assignment. Please verify your network connection and try again."
      );
    } catch (_error) {
      setSubmitError(
        "Unable to connect to the VeriWrite server. Please check your connection and try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const isImageFile =
    selectedFile &&
    (selectedFile.fileType === "JPG" ||
      selectedFile.fileType === "JPEG" ||
      selectedFile.fileType === "PNG");

  const selectedTeacher = teachers.find((t) => t.id === selectedTeacherId);

  return (
    <>
      <ScrollView
        className="flex-1"
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
      {/* Back Button + ANALYZE • VERIFY • TRUST Row */}
      <View className="flex-row items-center justify-between mb-3.5">
        <Pressable
          onPress={handleBackPress}
          disabled={isSubmitting}
          className={`w-9 h-9 rounded-xl bg-[#14192C] border border-[#222943] items-center justify-center ${
            isSubmitting ? "opacity-50" : "active:opacity-80"
          }`}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={17} color="#94A3B8" />
        </Pressable>

        <View className="flex-row items-center bg-[#112236] border border-[#1B3552] rounded-full px-3 py-1">
          <View
            style={styles.cyanDotGlow}
            className="w-1.5 h-1.5 rounded-full bg-[#38BDF8] mr-2"
          />
          <Text className="text-[9.5px] font-bold tracking-[1.3px] text-[#38BDF8] uppercase">
            ANALYZE • VERIFY • TRUST
          </Text>
        </View>
      </View>

      {/* Screen Heading */}
      <Text className="text-[24px] font-bold text-white tracking-tight mb-1.5">
        Upload Assignment
      </Text>
      <Text className="text-[13px] leading-[19px] text-[#8E96B0] mb-5">
        Submit your work for explainable AI verification and academic integrity
        analysis.
      </Text>

      {/* Field 1: Assignment Title */}
      <View className="mb-4">
        <View className="flex-row items-center justify-between mb-2">
          <Text className="text-[12px] font-semibold text-[#CBD5E1]">
            Assignment Title
          </Text>
          <Text className="text-[11px] font-semibold text-[#38BDF8]">
            Required
          </Text>
        </View>

        <View className="flex-row items-center bg-[#080B16] border border-[#192036] rounded-xl px-3.5 h-[48px]">
          <Ionicons
            name="document-text-outline"
            size={17}
            color="#64748B"
            style={{ marginRight: 10 }}
          />
          <TextInput
            value={assignmentTitle}
            onChangeText={(text) => {
              setAssignmentTitle(text);
              if (submitError) setSubmitError("");
            }}
            editable={!isSubmitting}
            maxLength={MAX_TITLE_LENGTH}
            placeholder="Enter assignment title"
            placeholderTextColor="#475569"
            className="flex-1 text-[13.5px] text-[#E2E8F0] py-2"
          />
        </View>
      </View>

      {/* Field 2: Course / Subject */}
      <View className="mb-4">
        <View className="flex-row items-center justify-between mb-2">
          <Text className="text-[12px] font-semibold text-[#CBD5E1]">
            Course / Subject
          </Text>
          <Text className="text-[11px] font-semibold text-[#38BDF8]">
            Required
          </Text>
        </View>

        <View className="flex-row items-center bg-[#080B16] border border-[#192036] rounded-xl px-3.5 h-[48px]">
          <Ionicons
            name="book-outline"
            size={17}
            color="#64748B"
            style={{ marginRight: 10 }}
          />
          <TextInput
            value={courseSubject}
            onChangeText={(text) => {
              setCourseSubject(text);
              if (submitError) setSubmitError("");
            }}
            editable={!isSubmitting}
            maxLength={MAX_COURSE_LENGTH}
            placeholder="Enter course code and subject"
            placeholderTextColor="#475569"
            className="flex-1 text-[13.5px] text-[#E2E8F0] py-2"
          />
        </View>

        {teacherSubjects.length > 0 ? (
          <View className="mt-2">
            <Text className="text-[10px] font-bold tracking-[0.5px] text-[#64748B] uppercase mb-1">
              Curriculum Subjects ({selectedTeacher?.name}):
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {teacherSubjects.map((sub) => {
                const fullSubjectStr = sub.code
                  ? `${sub.code}: ${sub.name}`
                  : sub.name;
                const isSelected = courseSubject === fullSubjectStr;
                return (
                  <Pressable
                    key={`tsub-${sub.id}`}
                    onPress={() => setCourseSubject(fullSubjectStr)}
                    className={`mr-2 px-2.5 py-1 rounded-lg border ${
                      isSelected
                        ? "bg-[#0C243B] border-[#38BDF8]"
                        : "bg-[#0B1020] border-[#182346]"
                    }`}
                  >
                    <Text
                      className={`text-[10.5px] font-bold ${
                        isSelected ? "text-[#38BDF8]" : "text-[#94A3B8]"
                      }`}
                    >
                      {sub.code ? `${sub.code} - ` : ""}
                      {sub.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
      </View>

      {/* Field 3: Teacher Name (Institute-Filtered Dropdown) */}
      <View className="mb-4">
        <View className="flex-row items-center justify-between mb-2">
          <Text className="text-[12px] font-semibold text-[#CBD5E1]">
            Teacher Name
          </Text>
          <Text className="text-[11px] font-semibold text-[#38BDF8]">
            Required
          </Text>
        </View>

        {/* Dropdown Selector Header */}
        <Pressable
          onPress={() => {
            if (!isLoadingTeachers && teachers.length > 0) {
              setIsTeacherDropdownOpen((prev) => !prev);
            }
          }}
          disabled={isSubmitting || isLoadingTeachers || teachers.length === 0}
          className={`flex-row items-center justify-between bg-[#080B16] border ${
            isTeacherDropdownOpen ? "border-[#38BDF8]" : "border-[#192036]"
          } rounded-xl px-3.5 h-[48px] ${
            isSubmitting || (teachers.length === 0 && !isLoadingTeachers)
              ? "opacity-80"
              : "active:opacity-90"
          }`}
          accessibilityRole="button"
          accessibilityLabel="Select Teacher"
        >
          <View className="flex-row items-center flex-1 mr-2">
            <Ionicons
              name="person-outline"
              size={17}
              color={selectedTeacher ? "#38BDF8" : "#64748B"}
              style={{ marginRight: 10 }}
            />
            {isLoadingTeachers ? (
              <View className="flex-row items-center">
                <ActivityIndicator
                  size="small"
                  color="#38BDF8"
                  style={{ marginRight: 8 }}
                />
                <Text className="text-[13px] text-[#94A3B8]">
                  Loading registered teachers...
                </Text>
              </View>
            ) : teachersError ? (
              <Text className="text-[13px] text-[#F87171] numberOfLines={1}">
                {teachersError}
              </Text>
            ) : teachers.length === 0 ? (
              <Text className="text-[13px] text-[#94A3B8]">
                No registered teachers in your institute
              </Text>
            ) : selectedTeacher ? (
              <Text className="text-[13.5px] font-medium text-[#E2E8F0] numberOfLines={1}">
                {selectedTeacher.name}
              </Text>
            ) : (
              <Text className="text-[13.5px] text-[#475569]">
                Select your teacher
              </Text>
            )}
          </View>

          {!isLoadingTeachers && teachers.length > 0 && (
            <Ionicons
              name={isTeacherDropdownOpen ? "chevron-up" : "chevron-down"}
              size={18}
              color="#94A3B8"
            />
          )}
        </Pressable>

        {/* Dropdown Options List */}
        {isTeacherDropdownOpen && !isLoadingTeachers && teachers.length > 0 && (
          <View className="bg-[#0C1020] border border-[#232B47] rounded-xl mt-1.5 overflow-hidden shadow-lg z-10">
            {teachers.map((teacher, tIdx) => {
              const isSelected = teacher.id === selectedTeacherId;
              return (
                <Pressable
                  key={teacher.id || `teacher-${tIdx}`}
                  onPress={() => {
                    setSelectedTeacherId(teacher.id);
                    setIsTeacherDropdownOpen(false);
                    if (submitError) setSubmitError("");
                  }}
                  className={`flex-row items-center justify-between px-3.5 py-3 border-b border-[#1A223B] ${
                    isSelected ? "bg-[#141C38]" : "active:bg-[#13192F]"
                  }`}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${teacher.name}`}
                >
                  <View className="flex-1 mr-2">
                    <Text
                      className={`text-[13.5px] ${
                        isSelected
                          ? "font-bold text-[#38BDF8]"
                          : "font-medium text-[#E2E8F0]"
                      }`}
                    >
                      {teacher.name}
                    </Text>
                    {teacher.email ? (
                      <Text className="text-[11px] text-[#64748B] mt-0.5">
                        {teacher.email}
                      </Text>
                    ) : null}
                  </View>
                  {isSelected && (
                    <Ionicons
                      name="checkmark-circle"
                      size={18}
                      color="#38BDF8"
                    />
                  )}
                </Pressable>
              );
            })}
          </View>
        )}

        {/* Informative notice if no teachers registered in institute */}
        {!isLoadingTeachers && teachers.length === 0 && !teachersError && (
          <View className="flex-row items-center bg-[#1B1924] border border-[#F59E0B]/30 rounded-xl p-2.5 mt-2">
            <Ionicons
              name="alert-circle-outline"
              size={16}
              color="#F59E0B"
              style={{ marginRight: 8 }}
            />
            <Text className="text-[11.5px] text-[#FDE68A] flex-1 leading-[16px]">
              No registered teachers found for your institution. Ask your faculty to register with your institution name.
            </Text>
          </View>
        )}
      </View>

      {/* Assignment File Section Header */}
      <View className="flex-row items-center justify-between mb-2">
        <Text className="text-[12px] font-semibold text-[#CBD5E1]">
          Assignment File
        </Text>
        <Text className="text-[11px] font-semibold text-[#10B981]">
          Cryptographic Pipeline
        </Text>
      </View>

      {/* Large Rounded Upload Card */}
      <View className="bg-[#14192C] border border-[#232B47] rounded-[20px] px-5 py-6 items-center mb-3">
        {/* Highlighted Upload Icon Box */}
        <View
          style={styles.uploadIconGlow}
          className="w-14 h-14 rounded-2xl bg-[#0B1426] border border-[#1B3552] items-center justify-center mb-3.5"
        >
          <Ionicons name="cloud-upload-outline" size={26} color="#38BDF8" />
        </View>

        <Text className="text-[15.5px] font-bold text-white mb-1 text-center">
          Upload Your Assignment
        </Text>

        <Text className="text-[12px] leading-[17px] text-[#8E96B0] text-center mb-4 px-4">
          Capture printed document photo, pick from gallery, or browse files
        </Text>

        {/* 3 Upload Options: Camera, Gallery, Browse */}
        <View className="flex-row items-center justify-center gap-2 w-full">
          {/* Camera Button */}
          <Pressable
            onPress={handleTakePhoto}
            disabled={isPickingFile || isSubmitting}
            className={`flex-1 bg-[#1F2742] border border-[#2E3A5F] rounded-xl py-2.5 px-1 items-center justify-center ${
              isPickingFile || isSubmitting ? "opacity-60" : "active:opacity-80"
            }`}
            accessibilityRole="button"
            accessibilityLabel="Take Photo with Camera"
          >
            <Ionicons
              name="camera-outline"
              size={18}
              color="#38BDF8"
              style={{ marginBottom: 3 }}
            />
            <Text className="text-[11px] font-bold text-[#E2E8F0]">
              Take Photo
            </Text>
          </Pressable>

          {/* Gallery Button */}
          <Pressable
            onPress={handlePickFromGallery}
            disabled={isPickingFile || isSubmitting}
            className={`flex-1 bg-[#1F2742] border border-[#2E3A5F] rounded-xl py-2.5 px-1 items-center justify-center ${
              isPickingFile || isSubmitting ? "opacity-60" : "active:opacity-80"
            }`}
            accessibilityRole="button"
            accessibilityLabel="Pick from Gallery"
          >
            <Ionicons
              name="images-outline"
              size={18}
              color="#38BDF8"
              style={{ marginBottom: 3 }}
            />
            <Text className="text-[11px] font-bold text-[#E2E8F0]">
              Gallery
            </Text>
          </Pressable>

          {/* Browse Files Button */}
          <Pressable
            onPress={handlePickDocument}
            disabled={isPickingFile || isSubmitting}
            className={`flex-1 bg-[#1F2742] border border-[#2E3A5F] rounded-xl py-2.5 px-1 items-center justify-center ${
              isPickingFile || isSubmitting ? "opacity-60" : "active:opacity-80"
            }`}
            accessibilityRole="button"
            accessibilityLabel="Browse Device Files"
          >
            <Ionicons
              name="folder-open-outline"
              size={18}
              color="#38BDF8"
              style={{ marginBottom: 3 }}
            />
            <Text className="text-[11px] font-bold text-[#E2E8F0]">
              Browse Files
            </Text>
          </Pressable>
        </View>
      </View>

      {/* File Validation Error Banner */}
      {fileError ? (
        <View className="bg-[#261219] border border-[#EF4444]/50 rounded-2xl p-3.5 mb-3.5 flex-row items-start">
          <Ionicons
            name="alert-circle-outline"
            size={18}
            color="#F87171"
            style={{ marginTop: 1, marginRight: 9 }}
          />
          <View className="flex-1">
            <Text className="text-[12px] font-bold text-[#FCA5A5] mb-0.5">
              File Selection Error
            </Text>
            <Text className="text-[11.5px] leading-[16px] text-[#FECACA]">
              {fileError}
            </Text>
          </View>
          <Pressable
            onPress={() => setFileError("")}
            hitSlop={8}
            className="ml-2 p-0.5"
            accessibilityRole="button"
            accessibilityLabel="Dismiss file error"
          >
            <Ionicons name="close" size={15} color="#FCA5A5" />
          </Pressable>
        </View>
      ) : null}

      {/* Selected File Card */}
      {selectedFile ? (
        <View className="bg-[#12172A] border border-[#202842] rounded-2xl p-3.5 mb-3.5 flex-row items-center">
          {/* Document / Image Thumbnail Box */}
          <View className="w-10 h-10 rounded-xl bg-[#0A1526] border border-[#16324F] items-center justify-center mr-3 overflow-hidden">
            {isImageFile && selectedFile?.uri ? (
              <Image
                source={{ uri: selectedFile.uri }}
                style={{ width: 40, height: 40, borderRadius: 10 }}
                resizeMode="cover"
              />
            ) : (
              <Ionicons
                name={isImageFile ? "image-outline" : "document-text-outline"}
                size={18}
                color="#38BDF8"
              />
            )}
          </View>

          {/* Original Filename, File Size in MB & File Type */}
          <View className="flex-1 pr-2">
            <View className="flex-row items-center">
              <Text
                className="text-[13px] font-bold text-white shrink mr-1.5"
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {selectedFile.name}
              </Text>
              <Ionicons
                name="checkmark-circle-outline"
                size={14}
                color="#10B981"
              />
            </View>

            <View className="flex-row items-center flex-wrap mt-0.5">
              <Text className="text-[11px] font-semibold text-[#38BDF8]">
                {selectedFile.fileType}
              </Text>
              <Text className="text-[11px] text-[#64748B] mx-1.5">•</Text>
              <Text className="text-[11px] text-[#8E96B0]">
                {selectedFile.sizeFormatted}
              </Text>
              <Text className="text-[11px] text-[#64748B] mx-1.5">•</Text>
              <Text className="text-[11px] font-semibold text-[#10B981]">
                {isSubmitting ? "Uploading securely..." : "Ready to analyze"}
              </Text>
            </View>
          </View>

          {/* Replace & Remove Actions */}
          <View className="flex-row items-center">
            <Pressable
              onPress={handlePickDocument}
              disabled={isPickingFile || isSubmitting}
              className={`bg-[#0B1528] border border-[#193052] rounded-lg px-2.5 py-1.5 mr-2 ${
                isPickingFile || isSubmitting ? "opacity-50" : "active:opacity-80"
              }`}
              accessibilityRole="button"
              accessibilityLabel="Replace selected file"
            >
              <Text className="text-[11px] font-bold text-[#38BDF8]">
                Replace
              </Text>
            </Pressable>

            <Pressable
              onPress={handleRemoveFile}
              disabled={isPickingFile || isSubmitting}
              className={`w-8 h-8 rounded-lg bg-[#1A1F35] border border-[#262E4D] items-center justify-center ${
                isPickingFile || isSubmitting ? "opacity-50" : "active:opacity-80"
              }`}
              accessibilityRole="button"
              accessibilityLabel="Remove selected file"
            >
              <Ionicons name="trash-outline" size={15} color="#94A3B8" />
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Submission Error Banner */}
      {submitError ? (
        <View className="bg-[#261219] border border-[#EF4444]/50 rounded-2xl p-3.5 mb-3.5 flex-row items-start">
          <Ionicons
            name="alert-circle-outline"
            size={18}
            color="#F87171"
            style={{ marginTop: 1, marginRight: 9 }}
          />
          <View className="flex-1">
            <Text className="text-[12px] font-bold text-[#FCA5A5] mb-0.5">
              Submission Error
            </Text>
            <Text className="text-[11.5px] leading-[16px] text-[#FECACA]">
              {submitError}
            </Text>
          </View>
          <Pressable
            onPress={() => setSubmitError("")}
            hitSlop={8}
            className="ml-2 p-0.5"
            accessibilityRole="button"
            accessibilityLabel="Dismiss submission error"
          >
            <Ionicons name="close" size={15} color="#FCA5A5" />
          </Pressable>
        </View>
      ) : null}

      {/* Upload Success Confirmation Banner */}
      {submitSuccess ? (
        <View className="bg-[#0B2220] border border-[#10B981]/50 rounded-2xl p-3.5 mb-3.5 flex-row items-start">
          <Ionicons
            name="checkmark-circle-outline"
            size={18}
            color="#34D399"
            style={{ marginTop: 1, marginRight: 9 }}
          />
          <View className="flex-1">
            <Text className="text-[12px] font-bold text-[#6EE7B7] mb-0.5">
              Upload Complete
            </Text>
            <Text className="text-[11.5px] leading-[16px] text-[#A7F3D0]">
              {submitSuccess}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Allowed Formats Card */}
      <View className="bg-[#0B0E1B] border border-[#192036] rounded-[18px] p-4 mb-5">
        <View className="flex-row items-center justify-between mb-2.5">
          <Text className="text-[10.5px] font-bold tracking-[0.8px] text-[#94A3B8] uppercase">
            ALLOWED FORMATS
          </Text>
          <Text className="text-[11px] font-semibold text-[#94A3B8]">
            Max: 10 MB
          </Text>
        </View>

        {/* Format Badges */}
        <View className="flex-row flex-wrap mb-3">
          {ALLOWED_FORMAT_BADGES.map((format) => (
            <View
              key={format}
              className="bg-[#161C30] border border-[#242D4A] rounded-md px-2.5 py-1 mr-1.5 mb-1.5"
            >
              <Text className="text-[10.5px] font-bold text-[#CBD5E1]">
                {format}
              </Text>
            </View>
          ))}
        </View>

        {/* Maximum File Size Note */}
        <View className="flex-row items-start">
          <Ionicons
            name="information-circle-outline"
            size={14}
            color="#38BDF8"
            style={{ marginTop: 1, marginRight: 7 }}
          />
          <Text className="flex-1 text-[11.5px] leading-[16px] text-[#64748B]">
            Maximum file size: 10 MB per individual submission.
          </Text>
        </View>
      </View>

      {/* Submit Assignment Gradient Button */}
      <Pressable
        onPress={handleSubmitAssignment}
        disabled={isSubmitting || isPickingFile}
        style={styles.submitGlow}
        className={`w-full ${
          isSubmitting || isPickingFile ? "opacity-75" : "active:opacity-90"
        }`}
        accessibilityRole="button"
        accessibilityLabel="Submit Assignment"
      >
        <LinearGradient
          colors={["#6366F1", "#3B82F6", "#22D3EE"]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={styles.submitGradient}
        >
          {isSubmitting ? (
            <>
              <ActivityIndicator
                size="small"
                color="#FFFFFF"
                style={{ marginRight: 9 }}
              />
              <Text className="text-white font-bold text-[15px]">
                Uploading Assignment...
              </Text>
            </>
          ) : (
            <>
              <Text className="text-white font-bold text-[15px] mr-2">
                Submit Assignment
              </Text>
              <Ionicons name="arrow-forward" size={17} color="#FFFFFF" />
            </>
          )}
        </LinearGradient>
      </Pressable>

      {/* Security Footer */}
      <View className="flex-row items-center justify-center mt-4 px-2">
        <Ionicons
          name="lock-closed-outline"
          size={13}
          color="#10B981"
          style={{ marginRight: 7 }}
        />
        <Text className="text-[9.5px] font-bold tracking-[1.1px] text-[#64748B] text-center uppercase leading-[14px]">
          256-BIT FORENSIC INTEGRITY GUARANTEED •{"\n"}ANALYZE • VERIFY • TRUST
        </Text>
      </View>
      </ScrollView>

      {/* Printed Image OCR Text Review & Correction Modal */}
      <OcrTextReviewModal
        visible={showOcrReviewModal}
        assignment={ocrUploadedAssignment}
        initialText={ocrExtractedText}
        onClose={() => {
          setShowOcrReviewModal(false);
          if (typeof onUploadSuccess === "function" && ocrUploadedAssignment) {
            onUploadSuccess(ocrUploadedAssignment);
          }
        }}
        onSaveOnly={handleOcrSaveOnly}
        onConfirmAndAnalyze={handleOcrConfirmAndAnalyze}
      />
    </>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 28,
  },
  cyanDotGlow: {
    shadowColor: "#38BDF8",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 4,
    elevation: 4,
  },
  uploadIconGlow: {
    shadowColor: "#38BDF8",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 8,
  },
  submitGlow: {
    shadowColor: "#38BDF8",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 8,
  },
  submitGradient: {
    height: 52,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
});
