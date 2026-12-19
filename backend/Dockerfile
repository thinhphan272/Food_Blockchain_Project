# Stage 1: Build Spring Boot Fat JAR natively on build host platform (fast ARM64 cross-builds)
FROM --platform=$BUILDPLATFORM maven:3.9.6-eclipse-temurin-21 AS build
WORKDIR /app

COPY pom.xml .
RUN --mount=type=cache,target=/root/.m2 mvn dependency:go-offline -B

COPY src ./src
RUN --mount=type=cache,target=/root/.m2 mvn clean package -DskipTests -B

# Stage 2: Production Runtime with Eclipse Temurin 21 JRE Alpine (linux/arm64)
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app

RUN addgroup -S smartchain && adduser -S smartchain -G smartchain
USER smartchain:smartchain

COPY --from=build /app/target/*.jar app.jar

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/api/v1/system/health || exit 1

ENTRYPOINT ["java", "-XX:+UseContainerSupport", "-XX:MaxRAMPercentage=75.0", "-jar", "app.jar"]
