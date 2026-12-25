# Build stage: compile and package the Spring Boot jar
FROM eclipse-temurin:21-jdk AS build
WORKDIR /app
COPY mvnw pom.xml ./
COPY .mvn ./.mvn
RUN ./mvnw dependency:go-offline -q
COPY src ./src
# Tests need a live database, so they're skipped here
RUN ./mvnw package -DskipTests -q && cp target/*.jar app.jar

# Production stage: run the jar on a JRE only
FROM eclipse-temurin:21-jre AS production
WORKDIR /app
RUN groupadd --system app && useradd --system --gid app app
COPY --from=build /app/app.jar ./app.jar
USER app
EXPOSE 8081
CMD ["java", "-jar", "app.jar"]
